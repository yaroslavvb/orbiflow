// What the loop tells a shutter of a frame's motion (src/page-loop.js, buildFrameMotion), and that the pane's plan
// takes it at its word (src/chain-gl-geom.js, resolveBlurPlan). His words, Fri 11 Dec 2026: "I want things to look
// smooth at 60 Hz no matter what the speed is".
import test from 'node:test';
import assert from 'node:assert/strict';

test('every motion the loop hands a shutter says its step and the shutter\'s setting', async () => {
  // The step is what an exposure covers (a frame that came late has a longer one), and the setting is what keeps
  // a shutter of one frame the plain box on such a frame too: a late frame's open time is as long as its step
  // whatever the setting, so the open time alone would give `&mblur=1` a soft end on every frame that came late.
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/page-loop.js', import.meta.url), 'utf8');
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
  const { createCameraAccumulator } = await import('../src/page-loop.js');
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
