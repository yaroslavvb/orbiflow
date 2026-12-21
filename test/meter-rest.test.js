// A view that something set while nothing moved the picture is not travel.
//
// The ghost meter measures a sphere's travel between two views: the one at the last frame it looked at, and the one
// now (a plane's is summed from its pans, and has no such memory). An address opened in the tab, another surface or
// a chart's own first view sets the view with no hand on it, and no frame in motion follows; the view the meter had
// kept was then the one from before, and the whole jump was charged to the first frame of the next Play: one ghost
// frame of 261 px at a score of 0.90 on 532 in the stereographic chart, where a second of Play travels 3.8 px a
// frame. tools/draw-sweep.mjs found it on Sun 13 Dec 2026 (its "reload" was an address opened in the same tab).
//
// The class (DESIGN_PRINCIPLES.md, 0): every view the meter measures between two states. Those are the sphere's five
// charts, Peirce's pan and the flat pattern's Riemann sphere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { defaultRiemannView } from '../src/euclid-chart.js';

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const W = 1705, H = 1082;
const rotX = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]));
// (an unblurred frame is counted as a ghost from a step of 18 px: fidelity.js, sampleGhosting)
const COUNTED = 18;

// Each case: where the view rested when the meter last looked (a), where an address put it (b), one frame of Play on
// from there (c), and how the page measures the travel between two of them.
const CASES = [
  ...SPHERE_CHARTS.map((chart) => ({
    name: `the sphere, ${chart}`,
    a: { sphereView: rotX(0), peircePan: chart === 'peirce' ? [0, 0] : null },
    b: { sphereView: rotX(0.4), peircePan: chart === 'peirce' ? [0, 0] : null },
    c: { sphereView: rotX(0.404), peircePan: chart === 'peirce' ? [0, 0] : null },
    measure: (now, fid) => computeCameraFidelityMotion({ kind: 'S', chart, W, H, sphereView: now.sphereView, prevSphereView: fid.prevSphereView, peircePan: now.peircePan, prevPeircePan: fid.prevPeircePan }),
  })),
  {
    name: "Peirce's pan",
    a: { sphereView: rotX(0), peircePan: [0, 0] }, b: { sphereView: rotX(0), peircePan: [0.6, 0.3] }, c: { sphereView: rotX(0), peircePan: [0.604, 0.3] },
    measure: (now, fid) => computeCameraFidelityMotion({ kind: 'S', chart: 'peirce', W, H, sphereView: now.sphereView, prevSphereView: fid.prevSphereView, peircePan: now.peircePan, prevPeircePan: fid.prevPeircePan }),
  },
  ...['wallpaper', 'rosette'].map((sub) => ({
    name: `a flat pattern's Riemann sphere, ${sub}`,
    a: { riemannView: defaultRiemannView(sub) }, b: { riemannView: mul(rotX(0.4), defaultRiemannView(sub)) }, c: { riemannView: mul(rotX(0.404), defaultRiemannView(sub)) },
    measure: (now, fid) => computeCameraFidelityMotion({ kind: 'E', chart: 'riemann', W, H, euclidSubtype: sub, riemannView: now.riemannView, prevRiemannView: fid.prevRiemannView }),
  })),
];

test('a view set at rest is not travel: the next frame in motion is charged its own step and no more, in every view measured between two states', () => {
  for (const k of CASES) {
    // as it was: the meter's last view stays where the last moving frame left it, and the jump is the next frame's
    const stale = createCameraAccumulator();
    stale.resetFidelity(k.a);
    const whole = k.measure(k.c, stale.fid).flowPx;
    assert.ok(whole > COUNTED, `${k.name}: the jump itself is ${whole.toFixed(1)} px, enough to be counted (the case must be able to fail)`);
    // as it is: a frame begins with nothing having moved the picture, and the meter's last view follows the view
    const acc = createCameraAccumulator();
    acc.resetFidelity(k.a);
    acc.atRest(k.b);
    const own = k.measure(k.c, acc.fid).flowPx, still = k.measure(k.b, acc.fid).flowPx;
    assert.ok(still < 1e-6, `${k.name}: at the view it was set to, no travel (${still})`);
    assert.ok(own > 0.05 && own < COUNTED && own < 0.05 * whole, `${k.name}: one frame of Play on from it is ${own.toFixed(2)} px, its own step, against ${whole.toFixed(1)} px with the jump in it`);
  }
});

test("a hand's move between two frames is travel still: the meter's last view stays, and the whole move is measured", () => {
  for (const k of CASES) {
    // a drag: the page says so before the view changes (beforePan), and the next frame begins with the pan pending
    const acc = createCameraAccumulator();
    acc.resetFidelity(k.a);
    acc.beforePan(k.a);
    acc.atRest(k.b);
    const dragged = k.measure(k.b, acc.fid).flowPx;
    assert.ok(dragged > COUNTED, `${k.name}: a drag of the same size, with the pan pending, is measured whole (${dragged.toFixed(1)} px)`);
    assert.ok(acc.beginFrame(k.b), `${k.name}: and the frame knows it began with a pan`);
  }
});

test('what the meter sums from the pans is left alone: only the views it compares follow a view set at rest', async () => {
  const { psuBoostX, psuMul, psuI } = await import('../src/vendor/psu.js');
  const acc = createCameraAccumulator();
  acc.resetFidelity({ sphereView: rotX(0) });
  acc.addH(psuBoostX(0.3), true); acc.addE([1, 0, 4, 5], true); acc.addSlide(0.25);
  acc.atRest({ sphereView: rotX(0.4), peircePan: [1, 2], riemannView: rotX(0.1) });
  assert.deepEqual(acc.fid.H, psuMul(psuBoostX(0.3), psuI()));
  assert.deepEqual(acc.fid.E, [1, 0, 4, 5]);
  assert.equal(acc.fid.slideDelta, 0.25);
  assert.deepEqual(acc.fid.prevSphereView, rotX(0.4));
  assert.deepEqual(acc.fid.prevPeircePan, [1, 2]);
  assert.deepEqual(acc.fid.prevRiemannView, rotX(0.1));
  // (a copy: the page's own view is changed in place by the next step)
  const live = rotX(0.2);
  acc.atRest({ sphereView: live });
  live[0] = 7;
  assert.equal(acc.fid.prevSphereView[0], 1);
  // (and a surface that is no sphere has no such view to keep)
  acc.atRest({ sphereView: null, peircePan: null, riemannView: null });
  assert.equal(acc.fid.prevSphereView, null);
});

test('pinch release and coast compose once, including a stationary midpoint or a reset before the next frame', () => {
  for (const ratio of [0.6, 1.05, 1.33]) {
    const acc = createCameraAccumulator();
    acc.beforePan();
    acc.addZoom(Math.log(ratio), 22, -16);
    acc.beforePan();
    acc.addE([1, 0, 3, 4], false);
    assert.ok(acc.beginFrame());
    acc.addZoom(Math.log(1.1), -8, 6);
    assert.deepEqual([acc.frame.zoomDx, acc.frame.zoomDy], [14, -10]);
    assert.ok(Math.abs(acc.frame.zoomLogDelta - Math.log(ratio * 1.1)) < 1e-12);
    assert.deepEqual(acc.frame.E, [1, 0, 3, 4]);
    assert.equal(acc.beginFrame(), false);
    assert.equal(acc.frame.zoomLogDelta, 0);
    assert.deepEqual([acc.frame.zoomDx, acc.frame.zoomDy], [0, 0]);
    acc.beforePan();
    acc.addZoom(Math.log(ratio), 22, -16);
    acc.resetAll();
    assert.equal(acc.beginFrame(), false);
    assert.equal(acc.frame.zoomLogDelta, 0);
    assert.deepEqual([acc.frame.zoomDx, acc.frame.zoomDy], [0, 0]);
  }
});

test('the loop: a frame that begins with nothing having moved the picture since the last one tells the meter so', () => {
  const loop = read('page-loop.js');
  assert.ok(loop.includes('let movesAtFrameEnd = -1;'), 'the count of moves at the last frame\'s end is kept');
  const at = loop.indexOf('if (page.view.moves === movesAtFrameEnd) camAcc.atRest(cam0);');
  assert.ok(at > 0, 'the view at rest is told to the meter only when no hand and no Play moved the picture between two frames');
  const begin = loop.indexOf('const hadPan = camAcc.beginFrame(cam0);');
  assert.ok(begin > at && begin - at < 120, 'and before the frame takes its own steps');
  const after = loop.indexOf('afterFrame(ctx) {'), end = loop.indexOf('movesAtFrameEnd = page.view.moves;');
  assert.ok(after > 0 && end > after && end < loop.indexOf("loop.registerStage('input.step'"), 'the count is read when the frame is done, after its own steps and its own drawing');
});
