// What the loop tells a shutter of a frame's motion (src/page-motion.js, buildFrameMotion), and that the pane's plan
// takes it at its word (src/chain-gl-geom.js, resolveBlurPlan). His words, Fri 11 Dec 2026: "I want things to look
// smooth at 60 Hz no matter what the speed is".
import test from 'node:test';
import assert from 'node:assert/strict';

test('every motion the loop hands a shutter says its step and the shutter\'s setting', async () => {
  // The step is what an exposure covers (a frame that came late has a longer one), and the setting is what keeps
  // a shutter of one frame the plain box on such a frame too: a late frame's open time is as long as its step
  // whatever the setting, so the open time alone would give `&mblur=1` a soft end on every frame that came late.
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/page-motion.js', import.meta.url), 'utf8');
  const from = src.indexOf('function buildFrameMotion(p)'), to = src.indexOf('\n  }\n', from);
  assert.ok(from > 0 && to > from, 'buildFrameMotion is where it was');
  const motions = src.slice(from, to).split('\n').filter((l) => /return \{ kind: '[SHE]'/.test(l));
  assert.equal(motions.length, 4, 'the sphere\'s, the hyperbolic plane\'s, the ring\'s and the flat plane\'s');
  for (const m of motions) {
    assert.match(m, /open: p\.openSec, step: p\.stepSec, shutter: cfg\.shutter, frameT: p\.frameT/);
  }
  // ... and the pane's plan takes the motion at its word (chain-gl-geom.js): one frame is the box at any speed
  const { resolveBlurPlan } = await import('../src/chain-gl-geom.js');
  const frameT = 1 / 60, late = { kind: 'H', open: 2 * frameT, step: 2 * frameT, frameT, tent: true, taps: 12, lattice: null };
  const plan = (shutter) => resolveBlurPlan({ ...late, shutter }, 120, { kTaps: 12, kPasses: 2, adaptive: true, allowTent: true, isTouch: true, prevStepPx: 120 });
  assert.equal(plan(1).soft, 0, 'a shutter of one frame, a late frame of 120 px: no soft end');
  assert.ok(plan(2).soft > 0, 'the shutter as shipped: the soft end');
});

test('a last drag applied between frames enters the shutter once, before the coast, on every geometry', async () => {
  const { createCameraAccumulator } = await import('../src/camera-accumulator.js');
  const { psuBoostX, psuMul, psuI } = await import('../src/vendor/psu.js');
  const acc = createCameraAccumulator();
  const pose = { sphereView: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: [1, 2] };
  const lifted = { sphereView: [0, 1, 0, -1, 0, 0, 0, 0, 1], peircePan: [2, 4] };
  acc.beginFrame(pose);
  acc.addE([1, 0, 20, 21], true);
  acc.addH(psuBoostX(0.8), true);
  acc.beforePan(pose);
  acc.addE([1, 0, 1, 0], false);
  acc.addH(psuBoostX(0.2), false);
  acc.beforePan(lifted);
  acc.addE([1, 0, 1, 0], false);
  assert.ok(acc.beginFrame(lifted));
  acc.addE([0, 1, 0, 0], true);
  acc.addH(psuBoostX(0.15), true);
  assert.deepEqual(acc.frame.E, [0, 1, 0, 2]);
  assert.deepEqual(acc.frame.H, psuMul(psuBoostX(0.15), psuMul(psuBoostX(0.2), psuI())));
  assert.deepEqual(acc.frame.prevSphereView, pose.sphereView);
  assert.deepEqual(acc.frame.prevPeircePan, pose.peircePan);
  for (const centre of [false, true]) {
    if (centre) { acc.beforePan(pose); acc.addE([1, 0, 1, 0], false); acc.resetAll(); }
    assert.ok(!acc.beginFrame(lifted));
    assert.deepEqual(acc.frame.E, [1, 0, 0, 0]);
    assert.deepEqual(acc.frame.H, psuI());
    assert.deepEqual(acc.frame.prevSphereView, lifted.sphereView);
  }
});

test('n-1214-143546: createDisc withZoomStep keeps shutter blur active during off-center setZoomAbout on every round chart while suppressing non-zoom jumps', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { decode } = await import('../src/model.js');
  const { fakeCanvas, swapGlobals } = await import('./_dom.js');
  const { createMockGl } = await import('./_gl-mock.js');
  const model238 = decode('k=238');
  const { gl: glMock, events } = createMockGl({
    uniforms: 'program',
    tagOf: (src) => (src.includes('uniform vec2 uZoomPivot') ? 'shutter' : 'other'),
    own: () => ({
      ARRAY_BUFFER: 0x8892,
      STATIC_DRAW: 0x88e4,
      LINEAR_MIPMAP_LINEAR: 0x2703,
      SRGB8_ALPHA8: 0x8c43,
      TRIANGLE_STRIP: 0x0005,
      isContextLost: () => false,
      getExtension: () => null,
      getParameter: () => 4096,
      pixelStorei() {},
      generateMipmap() {},
      deleteBuffer() {},
      scissor() {},
      enableVertexAttribArray() {},
      vertexAttribPointer() {},
      vertexAttribDivisor() {},
      drawArraysInstanced() {},
      drawElements() {},
      drawElementsInstanced() {},
    }),
  });
  const noop2d = () => ({
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    arc() {}, fillRect() {}, setLineDash() {}, quadraticCurveTo() {}, closePath() {},
    roundRect() {}, measureText: () => ({ width: 14 }), fillText() {},
    fill() {}, stroke() {}, moveTo() {}, lineTo() {}, drawImage() {},
  });
  const rect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  const canvas = fakeCanvas({ gl: glMock, width: 1600, height: 1200, className: 'chain-gl', getBoundingClientRect: rect });
  const overlay = fakeCanvas({ ctx2d: noop2d, width: 1600, height: 1200, parentElement: canvas.parentElement, without: ['style', 'remove'], getBoundingClientRect: rect });
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} rect() {} },
  });
  t.after(page.restore);
  let clock = 2000;
  t.mock.method(globalThis.performance, 'now', () => clock);

  const disc = createDisc(overlay);
  const collar = [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]];
  // (the chart is said before every picture, as the page says it: page-loop.js. Until Thu 24 Dec 2026 this test drew without, and passed,
  // while on the page that very call forgot the zoom's shift, and no zoom about a pointer had a shutter)
  const draw = (chart, dtMs = 16.7) => {
    clock += dtMs;
    events.uniformsByTag.clear();
    disc.setChart(chart);
    disc.draw({
      kind: 'H', chart, print: 'chain', model: model238, colors: ['#18a'], names: ['c0'], collar,
      scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], rims: [], funnels: [] },
      zoom: disc.zoom, underPaint() {},
    });
    return disc.blurInfo();
  };

  for (const chart of ['disc', 'klein', 'log']) {
    disc.setChart(chart);
    disc.setViewOffset(0, 0);
    disc.setZoom(1);
    draw(chart, 16.7);
    disc.setZoomAbout(1.22, 180, 140);
    const pinchBlur = draw(chart, 16.7);
    assert.equal(pinchBlur.blurActive, true, `${chart}: off-center setZoomAbout keeps zoom shutter active`);
    // ... and it is exposed about the place under the hand, which is where the picture stands still (in the rim's radii from the middle, up)
    const pivot = events.uniformsByTag.get('shutter')?.uZoomPivot, held = [(180 - disc.cx()) / disc.Rpx(), (disc.cy() - 140) / disc.Rpx()];
    assert.ok(pivot && Math.hypot(pivot[0] - held[0], pivot[1] - held[1]) < 1e-9, `${chart}: about ${pivot}, and the hand is at ${held}`);
    disc.setZoomAbout(0.95, 180, 140);
    disc.setViewOffset(0.35, -0.2);
    const jumpedBlur = draw(chart, 16.7);
    assert.equal(jumpedBlur.blurActive, false, `${chart}: explicit viewOffset shift still suppresses zoom shutter`);
    // (the setting of the page's shutter holds for a zoom that nothing else goes with: mblur=0 is no exposure at all, mblur=1 the plain box)
    for (const [shutter, blurs, soft] of [[0, false, 0], [1, true, 0], [2, true, 1]]) {
      disc.shutter = shutter; disc.setZoom(1); draw(chart, 400);
      const [, info] = [1.22, 1.22 ** 2].map((zoom) => { disc.setZoomAbout(zoom, 180, 140); return draw(chart, 16.7); });
      assert.equal(info.blurActive, blurs, `${chart}: a shutter of ${shutter}`);
      if (blurs) assert.equal(info.blurSteps > 1, !!soft, `${chart}: a shutter of ${shutter}, ${info.blurSteps} steps long`);
    }
  }
});
