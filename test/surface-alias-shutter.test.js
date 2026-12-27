// n-1214-131207: per-moment arc-hull gather and adaptive tap scaling in src/blur3.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlur3, fineTaps, FINE_TAPS, MOST, MAX_TAPS, momentHullParts, hullSegmentCount, gatherTapCount } from '../src/blur3.js';
import { exposureWeights } from '../src/exposure.js';
import { TAP_PITCH_PX } from '../src/exposure-spacing.js';

test('momentHullParts and hullSegmentCount split fast curved rotations while keeping slow turns single-pass', () => {
  assert.equal(momentHullParts(6, 0.12), 1);
  assert.equal(momentHullParts(6, 0.30), 1);
  assert.equal(momentHullParts(6, 0.45), 2);
  assert.equal(momentHullParts(6, 0.65), 2);
  assert.equal(momentHullParts(6, 1.00), 2);
  assert.equal(momentHullParts(1, 0.65), 2);
  assert.equal(momentHullParts(0, 0.65), 1);

  assert.equal(hullSegmentCount(1, 0.65, false), 1);
  assert.equal(hullSegmentCount(6, 0.65, true), 1);
  assert.equal(hullSegmentCount(6, 0.12, false), 6);
  assert.equal(hullSegmentCount(6, 0.45, false), 9);
  assert.equal(hullSegmentCount(6, 0.65, false), 12);
  assert.equal(hullSegmentCount(6, 1.00, false), 12);
});

test('gatherTapCount keeps normal turns at baseTaps and scales fast multi-moment spins up to MAX_TAPS', () => {
  assert.equal(gatherTapCount(12, 100, 6, true, 800, 3410), 12);
  assert.equal(gatherTapCount(12, 430, 6, true, 800, 3410), 22);
  assert.equal(gatherTapCount(12, 597, 6, true, 800, 3410), 30);
  assert.equal(gatherTapCount(12, 739, 6, true, 800, 3410), MAX_TAPS);
  // Phone-width canvas (smaller dstW -> larger sum-texel step per moment)
  assert.equal(gatherTapCount(12, 250, 6, true, 443, 1081), 22);
  // Single-moment / full-res / pose-change exposures stay at baseTaps
  assert.equal(gatherTapCount(12, 600, 1, false, 800, 3410), 12);
  assert.equal(gatherTapCount(8, 0, 6, true, 800, 3410), 8);
  assert.equal(gatherTapCount(2, 0, 1, false, 800, 3410), 4);
  assert.equal(gatherTapCount(99, 0, 1, false, 800, 3410), MAX_TAPS);
});

test('createBlur3 per-moment arc-hull gather preserves additive linear blending across fading-end draws and presents at full canvas size', () => {
  const blend = { on: false, fn: null };
  const uniforms = {};
  const draws = [];
  let clears = 0;
  let curFbo = null;
  let curVp = null;
  let progSeq = 0;
  const gl = new Proxy({
    BLEND: 'BLEND', DEPTH_TEST: 'DEPTH_TEST', CULL_FACE: 'CULL_FACE',
    ONE: 1, ONE_MINUS_SRC_ALPHA: 'OMSA', FRAMEBUFFER_COMPLETE: 7,
    COLOR_BUFFER_BIT: 1, DEPTH_BUFFER_BIT: 2,
  }, {
    get(t, key) {
      if (key in t) return t[key];
      if (key === 'enable' || key === 'disable') return (cap) => { if (cap === 'BLEND') blend.on = key === 'enable'; };
      if (key === 'blendFunc') return (a, b) => { blend.fn = `${a} ${b}`; };
      if (key === 'bindFramebuffer') return (_tgt, fbo) => { curFbo = fbo; };
      if (key === 'viewport') return (x, y, w, h) => { curVp = [w, h]; };
      if (key === 'clear') return () => { clears++; };
      if (key === 'uniform1i' || key === 'uniform1f') return (loc, v) => { uniforms[loc] = v; };
      if (key === 'uniform2f') return (loc, a, b) => { uniforms[loc] = [a, b]; };
      if (key === 'uniform1fv') return (loc, v) => { uniforms[loc] = Float32Array.from(v); };
      if (key === 'drawArrays') return () => { draws.push({ fbo: curFbo, vp: curVp, blendOn: blend.on, blendFn: blend.fn, uEncode: uniforms.uEncode, uLinear: uniforms.uLinear, uTaps: uniforms.uTaps, uTap: uniforms.uTap, uMuch: uniforms.uMuch, uSpan: uniforms.uSpan }); };
      if (key === 'checkFramebufferStatus') return () => 7;
      if (key === 'getParameter') return () => 4;
      if (key === 'createFramebuffer') return () => ({ id: ++progSeq });
      return /^[A-Z0-9_]+$/.test(String(key)) ? String(key) : () => ({});
    },
  });
  const compile = () => ({
    p: { id: ++progSeq },
    u: {
      uSrc: 'uSrc', uWay: 'uWay', uHalf: 'uHalf', uVP: 'uVP', uVPs: 'uVPs',
      uBack: 'uBack', uPrevBall: 'uPrevBall', uRight: 'uRight', uUp: 'uUp', uOut: 'uOut',
      uStepScale: 'uStepScale', uTaps: 'uTaps', uInv: 'uInv', uSmall: 'uSmall',
      uSpan: 'uSpan', uTap: 'uTap', uMuch: 'uMuch', uLinear: 'uLinear', uEncode: 'uEncode',
    },
  });
  const B = createBlur3(gl, compile);
  B.size(3410, 2164, 1705, 1082);
  assert.equal(B.ok, true);
  assert.equal(B.many, true);
  assert.equal(B.perMoment, true);
  assert.equal(B.mw, 800);
  assert.equal(B.mh, 508);

  const cam = { VP: new Float32Array(16), r: [1, 0, 0], u: [0, 1, 0] }, near = (a, b) => Math.abs(a - b) < 1e-6;
  // (a tent of two steps: what the reads weigh is the page's one shape of an exposure, exposure.js, cut into the moments, the last of them the picture of now)
  const all = exposureWeights(MOST * 30, 1), light = [];
  B.shape(MOST, 30, 1);
  for (let k = 0; k < MOST; k++) {
    B.begin();
    // Simulate fading-end blending inside paint()
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);
    gl.disable(gl.BLEND);
    B.resolve();
    const clearsBefore = clears;
    B.hullSmall(cam, cam.VP, true, 2);
    assert.equal(clears, clearsBefore + 1);
    assert.deepEqual(uniforms.uHalf, [400, 254]);
    assert.equal(uniforms.uStepScale, 2);
    B.hullSmall(cam, cam.VP, false, 2);
    assert.equal(clears, clearsBefore + 1, 'second half-hull reuses waySmall without clearing');
    B.gatherMoment(k);
  }
  B.present();

  assert.equal(draws.length, MOST + 1);
  for (let k = 0; k < MOST; k++) {
    const d = draws[k];
    assert.deepEqual(d.vp, [800, 508]);
    assert.equal(d.blendOn, k > 0);
    if (k > 0) assert.equal(d.blendFn, '1 1', `moment ${k} accumulates with ONE, ONE`);
    assert.equal(d.uEncode, 0);
    assert.equal(d.uLinear, 0);
    assert.equal(d.uTaps, 30);
    assert.deepEqual(d.uSpan, [-0.5, 0.5]);
    for (let i = 0; i < 30; i++) assert.ok(near(d.uTap[i], all[(MOST - 1 - k) * 30 + i]), `moment ${k}, read ${i}`);
    assert.ok(near(d.uMuch, d.uTap.reduce((s, w) => s + w, 0)), 'what does not move weighs as much as all of the moment\'s reads');
    light.push(d.uMuch);
  }
  assert.ok(near(light.reduce((s, w) => s + w, 0), 1), 'all the light there is, and no more');
  assert.ok(near(light[0], light[MOST - 1]) && light[2] > 4 * light[0], `${light.map((w) => w.toFixed(3))}: pale at both ends`);
  const finalDraw = draws[MOST];
  assert.equal(finalDraw.fbo, null);
  assert.deepEqual(finalDraw.vp, [3410, 2164]);
  assert.equal(finalDraw.blendOn, false);
  // Legacy single-moment gather path still encodes sRGB directly to default framebuffer
  draws.length = 0;
  B.shape(1, 50, 0);
  B.hull(cam, cam.VP, 0, true, 1);
  assert.deepEqual(uniforms.uHalf, [1705, 1082]);
  B.gather(1, false);
  assert.equal(draws.length, 1);
  assert.equal(draws[0].fbo, null);
  assert.equal(draws[0].uEncode, 1);
  assert.equal(draws[0].uLinear, 0);
  assert.deepEqual(draws[0].uSpan, [-0.5, 0.5]);
  assert.equal(draws[0].uTaps, 50, 'one moment as fine as the canvas has as many reads as its way asks for');
  assert.ok(draws[0].uTap.every((w) => near(w, 1 / 50)), 'an even exposure: each read weighs the same');
  // A figure that has moved by itself is drawn as it is now, and all of its smear lies behind that.
  B.hull(cam, cam.VP, 1.4, true, 1);
  assert.equal(uniforms.uBack, 1.4);
  B.gather(1, false, 1, true);
  assert.deepEqual(draws[1].uSpan, [0, 1]);
});

test('one moment as fine as the canvas has a read for every 0.8 CSS px of its way, and gives way where they would be told apart', () => {
  for (const dense of [1, 2, 2.44]) {
    assert.equal(fineTaps(4 * dense, dense), 12);
    assert.equal(fineTaps(32 * dense, dense), 40);
    assert.equal(fineTaps(TAP_PITCH_PX * FINE_TAPS * dense, dense), FINE_TAPS);
    assert.equal(fineTaps((TAP_PITCH_PX * FINE_TAPS + 1) * dense, dense), 0);
    for (let px = 1; px < TAP_PITCH_PX * FINE_TAPS; px++) assert.ok(px / fineTaps(px * dense, dense) <= TAP_PITCH_PX, `${px} CSS px`);
  }
});
