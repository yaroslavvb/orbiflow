// The ghosts an exposure leaves, by a model of the eye (src/ghost-model.js), and the same weights on real frames
// (tools/lib/retina.mjs, ghostSeen). His note of Sat 12 Dec 2026, on the Voronoi of *532 on the globe, Play at x16,
// on the iPad and the laptop: "I'm seeing ghosting there, but the ghosting detector isn't logging them".
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAP_SEEN_PX, GHOST_FROM, GHOST_COUNT_JND, csf, seenWeight, exposureGain, followShare, exposureGhost, ghostScore,
  PRINT_EDGES, printEdges,
} from '../src/ghost-model.js';
import { computePerceptualGhosting } from '../src/fidelity-math.js';
import { ghostSeen } from '../tools/lib/retina.mjs';

// Play at xN crosses the picture's shorter side in the same time on every screen: 0.295 s at x16
const playStep = (spanPx, rate) => spanPx / (0.295 * 60 * 16 / rate);
// his two screens of that note: the picture's shorter side and the step the page reported at x16, CSS px
const IPAD = { spanPx: 864, stepPx: 48.73 }, LAPTOP = { spanPx: 524, stepPx: 29.55 };
const SCREENS = [['the iPad', 864, 45], ['the laptop, his window of that day', 524, 45], ['the laptop, a full window', 1000, 45], ['a phone', 400, 38]];

test('the eye: most sensitive to a few cycles a degree that stand or drift, and blind to fine fast flicker', () => {
  assert.equal(csf(0, 0), 0);
  assert.equal(csf(-1, 5), 0);
  const peak = Math.max(...[0.5, 1, 2, 3, 4, 6, 8].map((rho) => csf(rho, 0)));
  assert.ok(peak > 100 && peak < 1000, `at its best the eye sees a contrast of 1 in ${peak.toFixed(0)}`);
  assert.ok(csf(3, 0) > 5 * csf(30, 0), 'a still wave of 30 cycles a degree is far harder to see than one of 3');
  assert.ok(csf(8, 2) > 10 * csf(8, 30), 'and a wave of 8 cycles a degree flickering 30 times a second than one at 2');
  assert.ok(csf(8, 45) < 2, 'the motion itself, passing 45 times a second: not seen at all');
  for (const rho of [0.5, 2, 8, 20]) assert.equal(csf(rho, 7), csf(rho, -7), 'the same either way');
});

test('a held frame shows a wave at its pace and, weaker, a frame rate away on either side', () => {
  for (const rho of [1, 3, 8]) {
    assert.ok(seenWeight(rho, 0, 60) > seenWeight(rho, 0.5, 60), `${rho} cycles a degree: standing is seen better than flickering at 30 Hz`);
    assert.ok(seenWeight(rho, 0.1, 60) > 0);
    assert.ok(Math.abs(seenWeight(rho, 0.2, 60) - seenWeight(rho, -0.2, 60)) < 1e-9 * seenWeight(rho, 0.2, 60), 'the same either way');
  }
});

test('what an exposure keeps of a wave: an even step keeps none of the waves that would stand, a tent the square', () => {
  for (const phi of [1, 2, 3, 4]) assert.ok(exposureGain(phi, 1) < 1e-12, `an even step: nothing of a wave that turns ${phi} times a frame`);
  assert.ok(Math.abs(exposureGain(1.5, 1) - 2 / (3 * Math.PI)) < 1e-12, 'a fifth of the wave at one and a half turns');
  assert.ok(Math.abs(exposureGain(2.5, 1) - 2 / (5 * Math.PI)) < 1e-12, 'an eighth at two and a half');
  for (const phi of [0.8, 1.5, 2.5, 3.3]) {
    assert.ok(Math.abs(exposureGain(phi, 2) - exposureGain(phi, 1) ** 2) < 1e-12, `a tent of two is the step averaged once more (${phi})`);
    assert.ok(Math.abs(exposureGain(phi, 3) - exposureGain(phi, 1) ** 3) < 1e-12, `and three steps once more again (${phi})`);
    assert.ok(exposureGain(phi, 1.5) <= exposureGain(phi, 1) + 1e-12 && exposureGain(phi, 2) <= exposureGain(phi, 1.5) + 1e-12 || Math.abs(Math.sin(Math.PI * 0.5 * phi)) > 0.99, `a longer exposure keeps no more (${phi})`);
  }
  assert.ok(Math.abs(exposureGain(1.5, 0.5) - Math.abs(Math.sin(Math.PI * 0.75) / (Math.PI * 0.75))) < 1e-12, 'half a step is an even exposure of half the length');
  assert.equal(exposureGain(1.5, 0), 1, 'no exposure keeps the wave whole');
});

test('the Surface box averages one even row of samples over the whole shutter', () => {
  // Directly average the wave at the centres of each tap, including the camera-only case.
  for (const steps of [0.5, 1, 1.25, 2]) for (const samples of [2, 6, 72, 192]) {
    const perStep = samples / steps;
    for (const phi of [0.75, 1, 1.5, 2.75, perStep]) {
      let mean = 0;
      for (let k = 0; k < samples; k++) {
        const time = steps * ((k + 0.5) / samples - 0.5);
        mean += Math.cos(2 * Math.PI * time * phi) / samples;
      }
      assert.ok(Math.abs(exposureGain(phi, steps, perStep, true) - Math.abs(mean)) < 1e-10);
    }
  }
  assert.ok(exposureGain(1.5, 2, 0, true) < 1e-12);
  assert.ok(exposureGain(1.5, 2) > 0.04);
});

test('the meter keeps the Surface box and the soft end distinct at the same duration and density', () => {
  const opts = { stepPx: 41, blurActive: true, blurSteps: 2, blurTaps: 36, blurPasses: 1 };
  const tent = computePerceptualGhosting(opts);
  const box = computePerceptualGhosting({ ...opts, blurBox: true });
  assert.equal(box.exposureSteps, 2);
  assert.ok(box.leakJnd > tent.leakJnd, 'separate cache entries for an even row and a tent');
  const short = computePerceptualGhosting({ ...opts, blurBox: true, blurSteps: 0.5, blurTaps: 144 });
  assert.equal(short.exposureSteps, 0.5);
  assert.ok(short.leakJnd > box.leakJnd);
  for (const blurTaps of [1, 3]) {
    const sparse = computePerceptualGhosting({ ...opts, blurBox: true, blurTaps });
    assert.equal(sparse.exposureSteps, 2);
    assert.ok(sparse.combTerm > 0);
    assert.ok(sparse.score >= 0.7, 'sparse whole pictures across two steps still count');
  }
});

test('an eye follows a picture that takes over a second to cross, and none that crosses in a third of one', () => {
  for (const [name, spanPx, ppd] of SCREENS) {
    const at = (rate) => followShare(playStep(spanPx, rate), { spanPx, ppd });
    assert.equal(at(16), 0, `${name}, Play x16: the picture is gone before an eye is on it`);
    assert.ok(at(8) > 0.35 && at(8) < 0.55, `${name}, Play x8: about half the time (${at(8).toFixed(2)})`);
    assert.ok(at(4) > 0.6 && at(4) <= 0.76, `${name}, Play x4: most of the time (${at(4).toFixed(2)})`);
    assert.ok(at(1) > 0.9, `${name}, Play x1: nearly always (${at(1).toFixed(2)})`);
  }
  assert.equal(followShare(0), 1, 'a picture at rest is looked at');
  assert.equal(followShare(100, { spanPx: 4000, ppd: 45 }), 0, 'and no eye keeps up with 130 degrees a second, however wide the picture');
});

test('the model reads his view as its own frames read', () => {
  // tools/perf/motion-naturalness.mjs --ghosts-only, the Voronoi of *532 on the globe at the iPad's size, Sat 12 Dec
  // 2026: an eye at rest, jnd, at Play x4, x8 and x16. [step, no exposure, an even step, a step and a half, a tent]
  const frames = [[12.0, 38.5, 4.0, 2.8, 0.7], [24.0, 79.4, 7.6, 4.8, 1.5], [43.3, 133.0, 12.3, 7.7, 2.2]];
  for (const [stepPx, none, box, trap, tent] of frames) {
    const rest = (steps) => exposureGhost({ stepPx, steps, ppd: 45, spanPx: 864, contrast: 0.92 }).rest;
    const near = (got, want, what) => assert.ok(Math.abs(Math.log(got / want)) < Math.log(1.25), `${stepPx} px a frame, ${what}: the model ${got.toFixed(1)}, the frames ${want}`);
    near(rest(0.001), none, 'no exposure');
    near(rest(1), box, 'an even step');
    near(rest(1.5), trap, 'a step and a half');
    near(rest(2), tent, 'a tent of two');
  }
});

test('his case: an even step at Play x16 is counted on both his screens, and a tent of two is not', () => {
  for (const [name, o] of [['the iPad', IPAD], ['the laptop', LAPTOP]]) {
    const box = exposureGhost({ ...o, steps: 1, ppd: 45, contrast: 0.92 });
    assert.equal(box.follow, 0, `${name}: no eye follows it`);
    assert.ok(box.jnd >= GHOST_COUNT_JND, `${name}: an even step leaves ${box.jnd.toFixed(1)} jnd, and the page counts from ${GHOST_COUNT_JND}`);
    assert.ok(box.score >= 0.40, `${name}: counted (${box.score.toFixed(3)})`);
    const tent = exposureGhost({ ...o, steps: 2, ppd: 45, contrast: 0.92 });
    assert.ok(tent.jnd < 0.25 * box.jnd, `${name}: a tent of two leaves under a quarter of that (${tent.jnd.toFixed(1)})`);
    assert.ok(tent.score < 0.20, `${name}: and is not counted (${tent.score.toFixed(3)})`);
  }
});

test('the class: what an even step leaves grows with the step, a longer exposure leaves less, a followed picture none', () => {
  for (const [name, spanPx, ppd] of SCREENS) {
    let last = 0;
    for (const stepPx of [2, 4, 8, 12, 16, 24, 32, 48, 64, 100, 160]) {
      const at = (steps) => exposureGhost({ stepPx, steps, ppd, spanPx, contrast: 1 });
      const box = at(1), half = at(1.5), tent = at(2), three = at(3);
      // (past 100 px a frame the waves that count are longer than the picture's own areas, and it levels off)
      assert.ok(box.rest >= (stepPx <= 100 ? last - 1e-9 : 0.8 * last), `${name}, ${stepPx} px: an eye at rest sees no less of an even step's ends as the step grows (${box.rest.toFixed(2)} after ${last.toFixed(2)})`);
      last = Math.max(last, box.rest);
      assert.ok(half.rest <= box.rest + 1e-9 && tent.rest <= half.rest + 1e-9 && three.rest <= tent.rest + 1e-9, `${name}, ${stepPx} px: 1, 1.5, 2 and 3 steps: ${[box, half, tent, three].map((g) => g.rest.toFixed(2)).join(' ')}`);
      assert.ok(Math.abs(box.jnd - box.rest * (1 - box.follow)) < 1e-9, 'what is counted is the part of the time the eye rests');
      assert.ok(box.score >= 0 && box.score <= 2 && Number.isFinite(box.score));
    }
    // Play: counted at x16 with an even step on a tablet or a laptop, never at x4, and never with a tent of two
    for (const rate of [1, 2, 4, 8, 16]) {
      const stepPx = playStep(spanPx, rate);
      const box = exposureGhost({ stepPx, steps: 1, ppd, spanPx, contrast: 0.92 }), tent = exposureGhost({ stepPx, steps: 2, ppd, spanPx, contrast: 0.92 });
      if (rate <= 4) assert.ok(box.score < 0.15, `${name}, Play x${rate}: an even step is not graded (${box.score.toFixed(3)})`);
      if (rate === 16 && spanPx >= 500) assert.ok(box.score >= 0.40, `${name}, Play x16: an even step is counted (${box.score.toFixed(3)})`);
      assert.ok(tent.score < 0.20, `${name}, Play x${rate}: a tent of two is not counted (${tent.score.toFixed(3)})`);
    }
  }
  assert.deepEqual(exposureGhost({ stepPx: 0 }), { rest: 0, follow: 1, jnd: 0, score: 0 });
  assert.equal(exposureGhost({ stepPx: NaN }).score, 0);
  assert.equal(exposureGhost({ stepPx: 40, contrast: 0 }).jnd, 0, 'a picture with no contrast has no ghosts');
});

test('the scale: nothing under one jnd, counted from GHOST_COUNT_JND, the same step for every same factor', () => {
  assert.equal(ghostScore(0), 0);
  assert.equal(ghostScore(1), 0);
  assert.equal(ghostScore(NaN), 0);
  assert.ok(Math.abs(ghostScore(GHOST_COUNT_JND) - 0.40) < 1e-12);
  assert.ok(Math.abs(ghostScore(GHOST_COUNT_JND ** 2) - 0.80) < 1e-12);
  assert.equal(ghostScore(1e30), 2);
  let last = 0;
  for (let j = 1; j < 400; j *= 1.3) { const s = ghostScore(j); assert.ok(s >= last); last = s; }
});

test('the page\'s meter counts his case, and does not count the same frames with a soft end', () => {
  // The frames of that note: 132 moments under a pixel apart over the whole step, the pane's blur on. The meter
  // gave them 0.06 at any speed.
  const base = { dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.67, blurActive: true, blurPasses: 2, blurJitter: false };
  for (const [name, o] of [['the iPad', IPAD], ['the laptop', LAPTOP]]) {
    const even = computePerceptualGhosting({ ...base, ...o, blurTaps: 132, blurSteps: 1 });
    assert.ok(even.score >= 0.40 && even.grade !== 'none' && even.grade !== 'mild', `${name}: an even step is counted (${even.score.toFixed(3)}, ${even.grade})`);
    assert.ok(even.leakJnd >= GHOST_COUNT_JND && even.follow === 0 && even.exposureSteps === 1);
    const sharp = computePerceptualGhosting({ ...base, ...o, blurActive: false });
    assert.ok(even.score < sharp.score, `${name}: and still far under the same frame left sharp (${sharp.score.toFixed(3)})`);
    const soft = computePerceptualGhosting({ ...base, ...o, blurTaps: 66, blurSteps: 2 });
    assert.ok(soft.score < 0.20 && soft.score < 0.5 * even.score, `${name}: a tent of two is not counted (${soft.score.toFixed(3)})`);
    assert.equal(soft.exposureSteps, 2);
  }
  // a shutter that does not say how long it exposed is taken for an even step
  const silent = computePerceptualGhosting({ ...base, ...IPAD, blurTaps: 132 });
  assert.equal(silent.exposureSteps, 1);
  assert.ok(silent.score >= 0.40);
  // the class: on every screen, a covered even exposure is counted only where no eye can follow, never at Play x4
  for (const [name, spanPx] of SCREENS) for (const rate of [1, 2, 4, 8, 16]) {
    const stepPx = playStep(spanPx, rate), isPhone = spanPx < 450;
    const even = computePerceptualGhosting({ ...base, isPhone, spanPx, stepPx, blurTaps: Math.ceil(stepPx / 0.75), blurSteps: 1 });
    const soft = computePerceptualGhosting({ ...base, isPhone, spanPx, stepPx, blurTaps: Math.ceil(stepPx / 0.75), blurSteps: 2 });
    if (rate <= 4) assert.ok(even.score < 0.40, `${name}, Play x${rate}: an even step is not counted (${even.score.toFixed(3)})`);
    assert.ok(soft.score < 0.40, `${name}, Play x${rate}: a tent of two is not counted (${soft.score.toFixed(3)})`);
    assert.ok(soft.score <= even.score + 1e-12, `${name}, Play x${rate}: and never reads worse than the even step`);
  }
});

test('a print is weighed by its own edges: an even step at Play x16 is counted in the Voronoi, the Clocks and the Jets, not in the Fluid, the Ripples, the Pebbles or the Commas', () => {
  // What an even step leaves goes by the picture's edges, and the model was fitted to the Voronoi's. The same tool
  // on the other prints, Play at x16 on the 532 globe at the iPad's size, the page before the soft end reached the
  // sphere (every one of them an even step to the pixel): Clocks 11.6 jnd, Pebbles 3.8, Ripples 2.8, Commas 1.1,
  // where the Voronoi of his view read 12.6. A meter that counted them all alike would count ghosts in the
  // Ripples that their frames do not have. The Jets and the Fluid, whose shutter is an even step still, were read
  // on Sun 13 Dec 2026 from an even step made of the tool's own sharp pictures (the same view; windows of 40 to
  // 48 px a frame): the Jets 10.4 jnd (no exposure 104, a tent of two 2.0), the Fluid 4.7 (57 and 1.0). Until then
  // they counted as the Voronoi, and the Fluid at x16 was counted on every frame for ghosts its frames do not have.
  const base = { dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.67, blurActive: true, blurPasses: 2, blurJitter: false, blurTaps: 132, blurSteps: 1 };
  const read = { chain: 12.6, clocks: 11.6, jets: 10.4, fluid: 4.7, pebbles: 3.8, waves: 2.8, commas: 1.1 };
  const counted = { ipad: ['chain', 'clocks', 'jets'], laptop: ['chain', 'clocks'] };   // (the Jets in the laptop's small window: 7.5 jnd)
  // (Quotient has a configured weight but no measured reference in this set. The Waves, `fields`, were read at another pace: below)
  assert.deepEqual(Object.keys(PRINT_EDGES).sort(), [...Object.keys(read), 'quotient', 'fields'].sort());
  assert.equal(printEdges('quotient'), 0.35);
  assert.ok(computePerceptualGhosting({ ...base, ...IPAD, edges: printEdges('quotient') }).score < 0.40);
  for (const [kind, jnd] of Object.entries(read)) {
    const at = computePerceptualGhosting({ ...base, ...IPAD, edges: printEdges(kind) });
    // (the frames' windows went 29 to 48 px a frame, the page's own step 49: within a factor 1.4 of the reading)
    assert.ok(at.leakJnd > jnd / 1.4 && at.leakJnd < jnd * 1.4, `${kind}: the meter reads ${at.leakJnd.toFixed(1)} jnd where the frames read ${jnd}`);
    assert.equal(at.score >= 0.40, counted.ipad.includes(kind), `${kind}: ${at.score.toFixed(3)} (${at.grade})`);
    const lap = computePerceptualGhosting({ ...base, ...LAPTOP, edges: printEdges(kind) });
    assert.equal(lap.score >= 0.40, counted.laptop.includes(kind), `${kind} on the laptop: ${lap.score.toFixed(3)}`);
  }
  assert.equal(printEdges('chain'), 1);
  for (const kind of ['clocks', 'jets', 'fluid', 'pebbles', 'waves', 'commas']) assert.ok(printEdges(kind) > 0 && printEdges(kind) < 1);
  assert.ok(printEdges('clocks') > 0.8 && printEdges('jets') > 0.7 && printEdges('fluid') < 0.45 && printEdges('waves') < 0.35 && printEdges('pebbles') < 0.35 && printEdges('commas') < 0.15);
  // a print that was not measured counts as the Voronoi, and so does a meter that is told no print
  for (const kind of ['scrolls', 'drops', 'weave', 'kagome', 'rings', undefined, null, '', 'toString', 'constructor']) assert.equal(printEdges(kind), 1, String(kind));
  const told = computePerceptualGhosting({ ...base, ...IPAD, edges: 1 }), untold = computePerceptualGhosting({ ...base, ...IPAD });
  assert.equal(told.score, untold.score);
  // the weight scales what the model reads and nothing else: none of it, no ghost of the exposure's shape
  const none = computePerceptualGhosting({ ...base, ...IPAD, edges: 0 });
  assert.equal(none.leakJnd, 0);
  assert.ok(none.score < 0.15);
  for (const bad of [NaN, -1, Infinity]) assert.ok(computePerceptualGhosting({ ...base, ...IPAD, edges: bad }).score >= 0.40, `edges ${bad}: taken for the Voronoi's`);
});

test('the Waves have the most of such edges: what an even step of theirs leaves is what their own frames read, in every window', () => {
  // (px a picture, and jnd: an even step made of the tool's sharp pictures under Play at x16 at the iPad's size, Thu 31 Dec 2026. Until then their weight was a guess, a third of this)
  for (const [what, ...windows] of [['the globe of 532', [25.5, 16.2], [24, 14.5], [22.1, 12.8]], ['Peirce\'s square of 532', [26.7, 15.2], [26.7, 17.8], [26.7, 15.4]], ['the disc of 237', [26.9, 12.7], [23.7, 11.9]], ['the plane of 442', [26.7, 16.1], [26.7, 14.5], [26.7, 17.4]]]) for (const [stepPx, jnd] of windows) {
    const { rest } = exposureGhost({ stepPx, steps: 1, ppd: 45, hz: 60, contrast: printEdges('fields') });
    assert.ok(rest > jnd / 1.25 && rest < jnd * 1.25, `${what}, ${stepPx} px a picture: the model has ${rest.toFixed(1)} jnd where the frames read ${jnd}`);
  }
  for (const [kind, edges] of Object.entries(PRINT_EDGES)) assert.ok(kind === 'fields' || edges < PRINT_EDGES.fields, kind);
  // (and the page's meter takes each print's weight as it stands in the table: its cap was 1.5, for no print had more)
  const seen = (edges) => computePerceptualGhosting({ dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.67, blurActive: true, blurPasses: 2, blurTaps: 132, blurSteps: 1, ...IPAD, edges }).leakJnd;
  for (const [kind, edges] of Object.entries(PRINT_EDGES)) assert.ok(Math.abs(seen(edges) / seen(1) - edges) < 1e-9, `${kind}: ${seen(edges) / seen(1)} of the Voronoi's, by the table ${edges}`);
});

// ---- an exposure laid by moments: the gaps between them

const MOVING = { dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 1, blurActive: true, edges: 0.8 };

test('the gaps between the moments count where an eye can tell them apart, and the model reads them as the frames do', () => {
  for (const perStep of [4, 7, 14, 36]) for (const steps of [1, 1.5, 2]) {
    assert.ok(Math.abs(exposureGain(perStep, steps, perStep) - 1) < 1e-9, `a wave as long as a gap is kept whole (${perStep} a step, ${steps} steps)`);
    assert.ok(Math.abs(exposureGain(0.6, steps, perStep) - exposureGain(0.6, steps)) < 0.06, 'and one much longer than a gap goes as with no gaps');
    for (let phi = 0.1; phi < 2 * perStep; phi += 0.37) assert.ok(exposureGain(phi, steps, perStep) <= 1 + 1e-12);
  }
  // close moments read as no gaps at all, and wider gaps never read less
  for (const [name, spanPx, ppd] of SCREENS) for (const steps of [1, 1.5, 2]) for (const stepPx of [8, 20, 48, 100]) {
    const at = (gap) => exposureGhost({ stepPx, steps, ppd, spanPx, perStep: gap > 0 ? stepPx / gap : 0 }).rest;
    assert.equal(at(GAP_SEEN_PX - 0.05), at(0), `${name}, ${stepPx} px: closer than ${GAP_SEEN_PX} px is one smear`);
    for (const gap of [1.5, 2, 3, 5]) assert.ok(at(gap) >= at(0) - 1e-9, `${name}, ${stepPx} px, ${gap} px apart: ${at(gap)} against ${at(0)}`);
    assert.ok(at(5) > at(1.5), `${name}, ${stepPx} px: five px apart reads more than one and a half`);
  }
  // The frames themselves: the Jets of 2222 under a drag on Riemann's sphere, one pass of 28 moments at most on a
  // phone and 72 on the iPad (tools/lib/jets-bench.js, Sun 13 Dec 2026, counted by tools/lib/retina.mjs). Every one a
  // tent of two, or nearly. [what, the picture's shorter side, px a frame, moments, steps, jnd in the frames]
  const frames = [['phone', 421, 14, 21, 2, 1.8], ['phone', 421, 20, 28, 2, 1.8], ['phone', 421, 26, 28, 2, 1.9], ['phone', 421, 32, 28, 2, 2.4], ['phone', 421, 40, 28, 2, 2.8],
    ['phone', 421, 50, 28, 2, 3.5], ['phone', 421, 70, 28, 2, 6.0], ['iPad', 860, 24, 35, 1.93, 2.0], ['iPad', 860, 50, 72, 2, 2.6], ['iPad', 860, 90, 72, 2, 2.9], ['iPad', 860, 120, 72, 2, 3.8]];
  for (const [what, spanPx, stepPx, moments, steps, read] of frames) {
    const isPhone = what === 'phone', g = computePerceptualGhosting({ ...MOVING, isPhone, spanPx, stepPx, blurTaps: moments / steps, blurPasses: 1, blurJitter: isPhone, blurSteps: steps });
    const gap = stepPx * steps / moments, here = `${what}, ${stepPx} px a frame, moments ${gap.toFixed(1)} px apart: the meter reads ${g.leakJnd.toFixed(1)} jnd (${g.score.toFixed(2)}), the frames ${read}`;
    assert.ok(read < GHOST_COUNT_JND && g.score < 0.40, `${here}: not counted`);
    if (gap >= 5) assert.ok(g.leakJnd > read / 1.4 && g.leakJnd < read * 1.4, here);
  }
  // and where they stand wide apart they are counted, a soft end or none
  for (const steps of [1, 2]) assert.ok(computePerceptualGhosting({ ...MOVING, isPhone: true, spanPx: 421, stepPx: 110, blurTaps: 14, blurPasses: 1, blurJitter: true, blurSteps: steps }).score >= 0.40, `${steps} steps of moments 8 px apart`);
});

// ---- the same weights on frames (tools/lib/retina.mjs, ghostSeen)

/** A picture of soft-edged bars at uneven places, `shift` px along x: linear light, M x M. */
function bars(M, shift) {
  const img = new Float32Array(M * M), at = [5.3, 17.9, 24.2, 39.6, 47.1, 58.4];
  for (let x = 0; x < M; x++) {
    let v = 0.1;
    for (const c of at) { let d = ((x - shift - c) % M + M) % M; if (d > M / 2) d -= M; v += 0.6 * Math.exp(-0.5 * (d / 1.2) ** 2); }
    for (let y = 0; y < M; y++) img[y * M + x] = v;
  }
  return img;
}
/** N frames of that picture going `step` px a frame, each exposed by `kernel(u)`, u steps back from 0 to `reach`. */
function film(M, N, step, reach = 0, kernel = null) {
  const frames = [];
  for (let n = 0; n < N; n++) {
    if (!(reach > 0)) { frames.push(bars(M, n * step)); continue; }
    const acc = new Float32Array(M * M), parts = Math.ceil(reach * step * 4);
    let sum = 0;
    for (let k = 0; k < parts; k++) {
      const u = reach * (k + 0.5) / parts, w = kernel(u), im = bars(M, (n - u) * step);
      for (let i = 0; i < acc.length; i++) acc[i] += w * im[i];
      sum += w;
    }
    for (let i = 0; i < acc.length; i++) acc[i] /= sum;
    frames.push(acc);
  }
  return frames;
}

test('ghostSeen: nothing in a picture slow enough for the frames to show, nor in what stands still', () => {
  const M = 64, N = 8, ppd = 45;
  assert.equal(ghostSeen(film(M, N, 0.5), M, [0.5, 0], { ppd }).jnd, 0, 'half a pixel a frame: no wave turns three quarters of a cycle');
  const still = bars(M, 0);
  const stood = ghostSeen(Array.from({ length: N }, () => still), M, [9, 0], { ppd, still });
  assert.ok(stood.jnd < 1e-6, `a still picture taken off as still: ${stood.jnd}`);
  const untold = ghostSeen(Array.from({ length: N }, () => still), M, [9, 0], { ppd });
  assert.ok(untold.jnd > 10, 'and the same picture, not said to stand still, is all ghost: the caller takes off what stands');
  assert.throws(() => ghostSeen(film(48, N, 4), 48, [4, 0], { ppd }), /power of two/);
  assert.throws(() => ghostSeen(film(M, 3, 4), M, [4, 0], { ppd }), /four/);
  assert.throws(() => ghostSeen(film(M, N, 4), M, [4, 0], {}), /pixels a degree/);
});

test('ghostSeen: an even step leaves a small part of what no exposure shows, a tent of two a small part of that', () => {
  const M = 64, N = 8, ppd = 45;
  for (const step of [6, 9, 13]) {
    const read = (reach, kernel) => ghostSeen(film(M, N, step, reach, kernel), M, [step, 0], { ppd });
    const none = read(0), box = read(1, () => 1), tent = read(2, (u) => Math.min(u, 2 - u)), trap = read(1.5, (u) => Math.min(1, u / 0.5, (1.5 - u) / 0.5));
    assert.ok(none.jnd > 20, `${step} px a frame, no exposure: ${none.jnd.toFixed(1)} jnd`);
    assert.ok(box.jnd < 0.35 * none.jnd, `${step} px: an even step ${box.jnd.toFixed(1)} against ${none.jnd.toFixed(1)}`);
    assert.ok(trap.jnd < box.jnd, `${step} px: a step and a half ${trap.jnd.toFixed(1)} against ${box.jnd.toFixed(1)}`);
    assert.ok(tent.jnd < 0.5 * box.jnd, `${step} px: a tent of two ${tent.jnd.toFixed(1)} against ${box.jnd.toFixed(1)}`);
    assert.ok(Math.abs(none.jnd ** 2 - none.slow ** 2 - none.flicker ** 2) < 1e-6 * none.jnd ** 2, 'the slow part and the flicker add up, as squares');
    assert.ok(none.mean > 0.1 && none.contrast > 0);
  }
});

test('ghostSeen: the pace is read from the frames, so a wrong step only moves the line between motion and ghost', () => {
  const M = 64, N = 8, ppd = 45, step = 9;
  const frames = film(M, N, step, 1, () => 1);
  const right = ghostSeen(frames, M, [step, 0], { ppd }).jnd, off = ghostSeen(frames, M, [1.1 * step, 0], { ppd }).jnd;
  assert.ok(Math.abs(Math.log(off / right)) < Math.log(1.5), `a step a tenth too long: ${off.toFixed(2)} against ${right.toFixed(2)}`);
  // across the motion the picture has no waves: a step given at right angles reads nothing
  assert.ok(ghostSeen(frames, M, [0, step], { ppd }).jnd < 0.05 * right);
  assert.equal(GHOST_FROM, 0.75);
});
