// Cut label class (n-1214-131724): every chart that chooses a fresh copy
// of a name on each draw. Five spherical charts, both rendering paths,
// and all projected Euclidean charts. The plane and H carry tags
// with the camera instead. Exercise marks off, as in the laptop report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureLabelTracker } from '../src/feature-label-jump.js';
import { createCopyLabelChooser } from '../src/copy-labels.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';
import { makeModel, parseSignature, applyView } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { sceneFlat } from '../src/flat.js';
import { I3, mul } from '../src/vendor/sym/geom.js';
import { SPHERE_CHARTS, sphereChartGeom } from '../src/sphere-chart.js';
import { EUCLID_CHARTS, defaultRiemannView, euclidChartGeom, listedRound, riemannConeRadius, riemannLineRadius, stepRiemannView } from '../src/euclid-chart.js';
import { standing, angleFor } from './_ball-truth.js';
import { pick } from '../tools/lib/devices.mjs';

const { width: W, height: H } = pick('laptop')[0].viewport;

function canvas() {
  const painted = new Map();
  const noop = () => {};
  const ctx = new Proxy({
    measureText: () => ({ width: 24 }),
    fillText: (text, x, y) => painted.set(text, [x, y - 0.5]),
    createRadialGradient: () => ({ addColorStop: noop }),
  }, { get: (o, k) => o[k] ?? noop });
  return { ctx, painted };
}

test('432 slow turn from the reported pose: smooth tracking and handoff produce zero jumps across all sphere charts', () => {
  const model = makeModel(parseSignature('432'));
  assert.ok(applyView(model, '0.599012_0.0165432_0.3628138_0.7136365'));
  const names = ['A', 'B', 'C'], colors = ['#123', '#456', '#789'];
  const refSc = sceneSphere({ ...model.st, view: I3 });
  for (const chart of SPHERE_CHARTS) for (const gl of [true, false]) {
    const tracker = createFeatureLabelTracker(), painter = createSpherePainter(tracker);
    const G = sphereChartGeom(chart, W, H);
    const { ctx, painted } = canvas();
    let before = new Map(), prev = model.st.view;
    const seenCounts = new Map(names.map((n) => [n, 0]));
    for (let i = 0; i <= 80; i++) {
      const s = Math.sin(i * 0.02), c = Math.cos(i * 0.02);
      const view = mul([c, 0, s, 0, 1, 0, -s, 0, c], model.st.view);
      const scene = sceneSphere({ ...model.st, view });
      const o = { scene, sphereView: view, names, colors, collar: [], marks: false };
      const opts = { o, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, nS: names.length, viewS: view, isFluid: true, marksOff: true };
      tracker.begin('S', chart, W, H);
      painted.clear();
      if (gl) painter.paintSphereGLOverlay(ctx, { ...opts, sphereChart: chart, G, refSc, useViewOnRef: true, skipMarksDraw: true, hasNamesS: true });
      else if (chart === 'globe') painter.paintSphereGlobe(ctx, { ...opts, scS: scene });
      else painter.paintSphereProjected(ctx, G, o, opts);
      const { speedPx } = computeCameraFidelityMotion({ kind: 'S', chart, W, H, sphereView: view, prevSphereView: prev });
      const event = tracker.take(speedPx);
      assert.equal(event, null, chart + ' / ' + (gl ? 'GL' : '2D') + ' / ' + i);
      for (const [name, [x, y]] of painted) {
        seenCounts.set(name, seenCounts.get(name) + 1);
        const old = before.get(name);
        if (old) {
          const d = Math.hypot(x - old[0], y - old[1]);
          assert.ok(d < 60, `${chart} / ${gl ? 'GL' : '2D'} / ${i} ${name} moved ${d}`);
        }
      }
      prev = view;
      before = new Map(painted);
    }
    for (const n of names) {
      assert.ok(seenCounts.get(n) >= 70, `${chart} / ${gl ? 'GL' : '2D'} label ${n} visible ${seenCounts.get(n)}/81 frames`);
    }
  }
});

test('all projected Euclidean charts hold their copy across nearly tied switches without jumping', t => {
  if (!globalThis.Path2D) {
    globalThis.Path2D = class {};
    t.after(() => { delete globalThis.Path2D; });
  }
  for (const chart of EUCLID_CHARTS.filter(c => c !== 'plane')) {
    const tracker = createFeatureLabelTracker(), draw = createEuclidDrawer(tracker);
    const { ctx, painted } = canvas();
    const subtype = chart === 'ring' ? 'frieze' : 'wallpaper';
    // (the inverted plane as it opens: with the plane's origin in front it shows nothing but that. And by the origin a step of a hundredth is 17 px long, more than the 6 that the picture is said to have moved: so the two stand farther out)
    const G = euclidChartGeom(chart, W, H, { subtype, riemannView: chart === 'inverted' ? defaultRiemannView(subtype, chart) : I3 });
    assert.equal(G.chart, chart);
    let before;
    for (const d of [-0.005, 0.005]) {
      const cones = [-1, 1].map(sign => ({
        f: 0, p: chart === 'ring' ? [sign * 0.3, sign * d, 1] : [sign * (chart === 'inverted' ? 1.2 : 0.5) + d, 0, 1],
      }));
      tracker.begin('E', chart, W, H);
      draw(ctx, { euclidGeom: G, marksOff: true, isFluid: true, scene: { cones }, names: ['A'], colors: ['#123'] });
      const now = painted.get('A');
      assert.ok(now, chart);
      const event = tracker.take(6);
      assert.equal(event, null, chart);
      if (before) {
        assert.ok(Math.hypot(now[0] - before[0], now[1] - before[1]) < 20, chart);
      }
      before = now;
    }
  }
});

// (n-1218-100234. A name stood by the copy that is nearest to the ball's own middle, which far in is outside the pane: at its side, and from a hundred thousand times on, where all copies are as near to that as doubles say, by the leftmost)
test('far in on Riemann\'s sphere a name stands near the middle of the picture, and under a hand it goes from copy to copy no more often than at 30 times', t => {
  if (!globalThis.Path2D) { globalThis.Path2D = class {}; t.after(() => { delete globalThis.Path2D; }); }
  const model = makeModel(parseSignature('2222')), names = ['A', 'B', 'C', 'D'], colors = ['#123', '#456', '#789', '#abc'], went = [];
  for (const Z of [30, 1e4, 1e6, 1e10]) {
    const v = standing({ W, H, Z, d: angleFor(2, 2.1, Z, 200, 0.47 * Math.min(W, H)) }), draw = createEuclidDrawer(null), { ctx, painted } = canvas(), unit = (x, y) => { const p = [(x - v.cx) / v.Rpx, (v.cy - y) / v.Rpx]; return [...p, Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)]; };
    let rv = v.riemannView, was = new Map(), gone = 0;
    const paint = () => { const G = Object.assign(euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: rv }), { cx: v.cx, cy: v.cy }), scene = sceneFlat(model.st, 8, { at: listedRound(G), coneR: riemannConeRadius(G), lineR: riemannLineRadius(G) }); painted.clear(); draw(ctx, { euclidGeom: G, view: model.st.view, marksOff: true, isFluid: true, scene, names, colors, rest: false }); };
    paint();
    for (const [name, [x, y]] of painted) assert.ok(Math.hypot(x - W / 2, y - H / 2) < 0.3 * Math.min(W, H), `at ${Z}: ${name} is at ${x.toFixed(0)}, ${y.toFixed(0)} of ${W} by ${H}`);
    assert.equal(painted.size, 4);
    for (let i = 0; i < 90; i++) { rv = stepRiemannView(rv, unit(700, 400), unit(691, 403)); paint(); for (const name of was.keys()) if (!painted.has(name)) gone++; was = new Map(painted); }
    went.push(gone);
  }
  assert.ok(went.every((n) => n <= went[0] + 3), `in 90 pictures of a drag a name went out ${went.join(', ')} times`);
});

test('2222 Riemann sphere rotation keeps labels smooth with zero jumps', t => {
  if (!globalThis.Path2D) {
    globalThis.Path2D = class {};
    t.after(() => { delete globalThis.Path2D; });
  }
  const model = makeModel(parseSignature('2222'));
  const scene = sceneFlat(model.st, 4);
  const tracker = createFeatureLabelTracker(), draw = createEuclidDrawer(tracker);
  const { ctx, painted } = canvas();
  const names = ['A', 'B', 'C', 'D'], colors = ['#123', '#456', '#789', '#abc'];
  let prev = I3;
  for (let i = 0; i <= 60; i++) {
    const s = Math.sin(i * 0.025), c = Math.cos(i * 0.025);
    const rv = [c, 0, s, 0, 1, 0, -s, 0, c];
    const G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', riemannView: rv });
    tracker.begin('E', 'riemann', W, H);
    painted.clear();
    draw(ctx, { euclidGeom: G, view: model.st.view, marksOff: true, isFluid: true, scene, names, colors, rest: false });
    const { speedPx } = computeCameraFidelityMotion({ kind: 'E', chart: 'riemann', W, H, riemannView: rv, prevRiemannView: prev });
    assert.equal(tracker.take(speedPx), null, 'riemann step ' + i);
    assert.ok(painted.size >= 2, 'riemann step ' + i + ' labels visible');
    prev = rv;
  }
});

test('createCopyLabelChooser handles hysteresis, fade handoff, single-copy retention, and rest settling', () => {
  const chooser = createCopyLabelChooser();
  const tracker = createFeatureLabelTracker();
  const objA = [0, 0, 1], objB = [0, 1, 0];

  // Step 0: picks A at alpha 1
  chooser.beginFrame('k', [0], false);
  tracker.begin('S', 'globe', W, H);
  let res = chooser.pick(0, [
    { px: 400, py: 500, score: 0.7, health: 1, obj: objA },
    { px: 900, py: 500, score: 0.65, health: 1, obj: objB },
  ], { rest: false });
  assert.equal(res.cand.obj, objA);
  assert.equal(res.alpha, 1);
  tracker.place(0, 'A', res.cand.px, res.cand.py);
  assert.equal(tracker.take(8), null);

  // Step 1: B overtakes score while A is still healthy -> holds A (hysteresis)
  chooser.beginFrame('k', [1], false);
  tracker.begin('S', 'globe', W, H);
  res = chooser.pick(0, [
    { px: 407, py: 500, score: 0.60, health: 0.9, obj: objA },
    { px: 907, py: 500, score: 0.80, health: 1.0, obj: objB },
  ], { rest: false });
  assert.equal(res.cand.obj, objA);
  assert.equal(res.alpha, 1);
  tracker.candidate(0, 407, 500);
  tracker.candidate(0, 907, 500);
  tracker.place(0, 'A', res.cand.px, res.cand.py);
  assert.equal(tracker.take(8), null);

  // Steps 2..10: A approaches exit edge (health < 0.72) while B is healthy -> A fades out, 1-frame break, B fades in, 0 jumps
  let sawFadeOut = false, sawGap = false, sawFadeIn = false, xA = 407;
  for (let i = 2; i <= 15; i++) {
    xA += 8;
    const hA = Math.max(0.05, 0.70 - (i - 2) * 0.14);
    chooser.beginFrame('k', [i], false);
    tracker.begin('S', 'globe', W, H);
    tracker.candidate(0, xA, 500);
    tracker.candidate(0, 900 + i * 5, 500);
    res = chooser.pick(0, [
      { px: xA, py: 500, score: 0.2, health: hA, obj: objA },
      { px: 900 + i * 5, py: 500, score: 0.9, health: 1.0, obj: objB },
    ], { rest: false });
    if (!res) { sawGap = true; }
    else {
      if (res.cand.obj === objA && res.alpha < 1) sawFadeOut = true;
      if (res.cand.obj === objB && res.alpha < 1) sawFadeIn = true;
      tracker.place(0, 'A', res.cand.px, res.cand.py);
    }
    assert.equal(tracker.take(8), null, 'step ' + i);
  }
  assert.ok(sawFadeOut && sawGap && sawFadeIn, `fadeOut=${sawFadeOut} gap=${sawGap} fadeIn=${sawFadeIn}`);

  // Single-copy retention: when no better copy exists, keep showing near edge
  chooser.beginFrame('solo', [0], false);
  res = chooser.pick(0, [{ px: 100, py: 500, score: 0.2, health: 0.1, obj: objA }], { rest: false });
  assert.ok(res && res.alpha === 1);

  // Rest settle: stationary rest settles mid-fade to alpha = 1
  chooser.beginFrame('solo', [0], false);
  res = chooser.pick(0, [{ px: 100, py: 500, score: 0.2, health: 0.1, obj: objA }], { rest: true });
  assert.ok(res && res.alpha === 1);
});

test('consecutive visible placements only, one event for the largest jump, no raw names', () => {
  function pair({ first = 80, second = 280, near = 84, step = 4, text = 'private', chart = 'globe', w = W, gap = false, reset = false } = {}) {
    const tracker = createFeatureLabelTracker();
    tracker.begin('S', 'globe', W, H);
    tracker.place(0, 'private', first, 75);
    if (gap) tracker.begin('S', 'globe', W, H);
    if (reset) tracker.reset();
    tracker.begin('S', chart, w, H);
    tracker.candidate(0, near, 75);
    tracker.candidate(0, second, 75);
    tracker.place(0, text, second, 75);
    const event = tracker.take(step);
    assert.equal(tracker.take(1), null);
    return event;
  }
  for (const opts of [{ first: -1 }, { second: W }, { near: -2 }, { near: 270 }, { text: 'changed' },
    { second: 98 }, { step: 70 }, { step: 0 }, { step: NaN }, { gap: true }, { reset: true },
    { chart: 'stereo' }, { w: pick('laptop-frame')[0].viewport.width }]) assert.equal(pair(opts), null);
  const event = pair();
  assert.equal(event.kind, 'feature-label-jump');
  assert.equal(event.score, 200);
  assert.ok(!JSON.stringify(event).includes('private'));
  const tracker = createFeatureLabelTracker();
  tracker.begin('S', 'globe', W, H);
  for (const f of [1, 3]) tracker.place(f, 'A', 50, f * 50);
  tracker.begin('S', 'globe', W, H);
  for (const f of [1, 3]) {
    tracker.candidate(f, 50 + f, f * 50);
    tracker.candidate(f, 50 + f * 80, f * 50);
    tracker.place(f, 'A', 50 + f * 80, f * 50);
  }
  const result = tracker.take(5);
  assert.equal(result.copies, 2);
  assert.equal(result.meanStepPx, 2);
  assert.equal(result.px, 240);
});
