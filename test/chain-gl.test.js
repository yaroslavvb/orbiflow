import test from 'node:test';
import assert from 'node:assert/strict';

import { createChainGL } from '../src/chain-gl.js';
import { resolveBlurPlan, tier0BlurCapOf, blurOnsetRamp, discMaxTravelPx } from '../src/chain-gl-geom.js';
import { cullHypBall } from '../src/chain-gl-insts.js';
import { chartGeom, projectInto } from '../src/chart.js';
import { psuMaxTravel } from '../src/vendor/motion/motion-60hz.js';
import { softEnd } from '../src/exposure.js';
import { CHARTS } from '../src/chart.js';
import { straightRim } from '../src/chart-kinds.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { watchFirstDraws } from '../tools/lib/first-draws.mjs';
import * as STRANDS from '../src/chain-gl-shaders.js';
import * as SHEETS from '../src/chain-gl-sheets.js';
import * as FLATS from '../src/chain-gl-flat.js';

function makeChainMock() {
  let currentProg = null;
  const recordedPasses = [];
  let passUniforms = {};
  const { gl } = createMockGl({
    shaders: null,
    ext: 'parallel',
    without: ['getUniformBlockIndex', 'uniformBlockBinding', 'checkFramebufferStatus'],
    own: () => ({
      SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, TRIANGLE_STRIP: 0x0005,
      deleteBuffer: () => {}, enableVertexAttribArray: () => {}, vertexAttribPointer: () => {},
      vertexAttribDivisor: () => {}, pixelStorei: () => {}, scissor: () => {},
      useProgram: (p) => { currentProg = p; passUniforms = {}; },
      drawArrays: () => { recordedPasses.push({ prog: currentProg, uniforms: { ...passUniforms } }); },
      drawArraysInstanced: () => {},
      uniform1i: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
      uniform1f: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
      uniform2f: (loc, x, y) => { if (loc) passUniforms[loc.name] = [x, y]; },
      uniform3f: (loc, x, y, z) => { if (loc) passUniforms[loc.name] = [x, y, z]; },
      uniform4f: (loc, x, y, z, w) => { if (loc) passUniforms[loc.name] = [x, y, z, w]; },
      uniform4fv: (loc, v) => { if (loc) passUniforms[loc.name] = Array.from(v); },
      checkFramebufferStatus: () => 0x8cd5,
    }),
  });
  const canvas = fakeCanvas({ gl, width: 1800, height: 1400, className: 'chain-gl' });
  const overlayCanvas = fakeCanvas({ width: 1800, height: 1400, parentElement: canvas.parentElement, without: ['style', 'remove'] });
  return { canvas, overlayCanvas, recordedPasses };
}

// How far behind the pose each tap of a recorded pass stands, in seconds, read back from the matrices the shader was
// handed: a boost of rate `b` in the disc and in Klein's chart, the same as a Möbius map in the half-plane and the band, a shift of
// `b * scalePx` pixels a second on the plane.
function tapTausOf(pass, { b, chart = 'disc', scalePx = 1 }) {
  const n = pass.uniforms.uTaps, m = pass.uniforms.uTapsMat, out = [];
  for (let j = 0; j < n; j++) {
    const o = j * 4;
    if (chart === 'plane') out.push(m[o + 2] / (b * scalePx));
    else if (straightRim(chart)) out.push(Math.asinh(Math.hypot(0.5 * (m[o + 1] + m[o + 2]), 0.5 * (m[o] - m[o + 3]))) / b);
    else out.push(Math.asinh(Math.hypot(m[o + 2], m[o + 3])) / b);
  }
  return out;
}
// The moments of the whole blur: a tap of the second pass reads a picture the first has already moved.
function momentsOf(passes, how) {
  let out = [0];
  for (const pass of passes) {
    const taus = tapTausOf(pass, how), next = [];
    for (const at of out) for (const tau of taus) next.push(at + tau);
    out = next;
  }
  return out.sort((x, y) => x - y);
}
// The exposure contract: the moments stand at equal distances over the step, each in the middle of its own part.
function assertEvenOver(moments, T, label) {
  const pitch = T / moments.length;
  moments.forEach((at, i) => {
    assert.ok(Math.abs(at - (i + 0.5) * pitch) < 0.05 * pitch, `${label}: moment ${i} of ${moments.length} stands ${at} s behind the pose, wanted ${(i + 0.5) * pitch}`);
  });
}

test('tier0BlurCapOf keeps 1.0 native scale up to 4096 px desktop/iPad viewports', () => {
  for (const [w, h] of [[800, 600], [1600, 1200], [2048, 2732], [2560, 1920], [3768, 2816], [4096, 2160]]) {
    assert.equal(tier0BlurCapOf(w, h), 1.0, `tier0BlurCapOf(${w}, ${h}) must stay 1.0`);
  }
  const ultra = tier0BlurCapOf(5120, 2880);
  assert.ok(ultra >= 0.75 && ultra <= 1.0, `5K cap (${ultra}) remains >= 0.75`);
});

test('blurOnsetRamp and resolveBlurPlan suppress sub-threshold blur and low-speed 1-pass jitter', () => {
  assert.equal(blurOnsetRamp(0), 0);
  assert.equal(blurOnsetRamp(0.75), 0);
  assert.equal(blurOnsetRamp(1.49), 0);
  assert.ok(blurOnsetRamp(1.5) === 0);
  assert.ok(blurOnsetRamp(2.3) > 0 && blurOnsetRamp(2.3) < 1);
  assert.equal(blurOnsetRamp(3.25), 1);

  const frameT = 1 / 60;
  const open = 2 * frameT;
  const slow1p = resolveBlurPlan({ kind: 'H', open, frameT, tent: false, taps: 8, jitter: true }, 2.5, {
    kTaps: 8, kPasses: 1, adaptive: true, allowTent: true, isTouch: false,
  });
  assert.equal(slow1p.passes, 1);
  assert.equal(slow1p.jitter, false, 'adaptive 1-pass disables jitter at low travel to prevent flicker-pop');

  const fast1p = resolveBlurPlan({ kind: 'H', open, frameT, tent: false, taps: 8, jitter: true }, 20, {
    kTaps: 8, kPasses: 1, adaptive: true, allowTent: true, isTouch: false,
  });
  assert.equal(fast1p.passes, 1);
  assert.equal(fast1p.jitter, true, 'adaptive 1-pass keeps jitter at fast travel');
});

test('chain-gl blur passes are strictly unidirectional trailing (tau >= 0, zero forward pre-echo)', (t) => {
  const { canvas, overlayCanvas, recordedPasses } = makeChainMock();
  const page = swapGlobals({
    Path2D: class {
      moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
    },
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) },
  });

  try {
    const chain = createChainGL(overlayCanvas);
    assert.ok(chain && chain.isReady());
    const target = chain.getBlurTarget(1800, 1400, 0, 2, 0);

    // The exposure contract (Sat 12 Dec 2026): a frame shows the average of the picture along the one step its pose
    // made, at moments an equal distance apart, with nothing ahead of the pose and nothing from before the step. Until
    // then sections 1 and 2 pinned both passes over [0, T] (a tent over two frames, its moments in bunches) and a
    // support of the whole `open`, and section 4 a first tap behind the pose: the first pass's first moment is now the
    // pose itself, and the moments of the two passes together are what stands strictly behind it.
    //
    // Every frame of this test is the first after rest (the pane hidden before it): the box, at any speed. What a
    // fast frame gets when the picture came the same way before it is the next test's.
    const fromRest = () => { chain.setVisible(false); recordedPasses.length = 0; };
    const expectEven = (label, passes, how, T) => {
      assert.equal(recordedPasses.length, passes);
      for (const [idx, pass] of recordedPasses.entries()) {
        const span = pass.uniforms.uLabSpan;
        if (how.chart !== 'plane') {
          assert.ok(Array.isArray(span), `${label} pass ${idx} sets uLabSpan`);
          assert.ok(span[0] >= 0, `${label} pass ${idx} tau0=${span[0]} must be >= 0 (no forward pre-echo)`);
          assert.ok(span[1] > span[0], `${label} pass ${idx} tau1=${span[1]} > tau0=${span[0]}`);
        }
        for (const [j, tau] of tapTausOf(pass, how).entries()) assert.ok(tau >= 0, `${label} pass ${idx} tap ${j} stands ${tau} s ahead of the pose`);
      }
      const moments = momentsOf(recordedPasses, how);
      assert.ok(moments[0] > 0, `${label}: the first moment (${moments[0]}) is behind the pose`);
      assert.ok(moments[moments.length - 1] < T, `${label}: the last moment (${moments[moments.length - 1]}) is inside the step ${T}`);
      assertEvenOver(moments, T, label);
      return moments.length;
    };

    // 1. Disc, two passes. A motion that says its step covers that step: a frame of 60 Hz, a frame that came a frame
    //    late (its whole real way), a frame of 120 Hz; and a shutter of less than a frame covers only its open time.
    for (const [what, step, open, frameT] of [
      ['a frame', 1 / 60, 1 / 30, 1 / 60], ['a late frame', 1 / 30, 1 / 30, 1 / 60],
      ['a 120 Hz frame', 1 / 120, 1 / 60, 1 / 120], ['half a shutter', 1 / 60, 1 / 120, 1 / 60],
    ]) {
      fromRest();
      const res = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
        W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
        motion: { X: { k: 0, br: 1.2, bi: 0 }, open, step, frameT, tent: true, taps: 12 },
        travelPx: 140,
      });
      assert.equal(res.blurred, true);
      assert.equal(res.passes, 2);
      const count = expectEven(`disc, ${what}`, 2, { b: 1.2 }, Math.min(step, open));
      assert.equal(res.effectiveTaps, count, `disc, ${what}: effectiveTaps is the count of the moments`);
      assert.equal(recordedPasses[0].uniforms.uTapPhase, 0, 'the first pass lays a moment at the start of each part');
      assert.equal(recordedPasses[1].uniforms.uTapPhase, 0.5, 'the second pass fills one part, its taps in the middle of theirs');
    }
    //    A motion that does not say its step (the zoom's own, section 6) is counted as a frame's: half of a shutter
    //    that stands open for two.
    fromRest();
    const discTent = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
      travelPx: 140,
    });
    assert.equal(discTent.blurred, true);
    assert.equal(discTent.passes, 2);
    assert.equal(discTent.effectiveTaps, expectEven('disc, no step said', 2, { b: 1.2 }, 1 / 60));

    // 2. Disc, two passes of a motion that asks for no dense budget: the same window, the same even moments
    fromRest();
    const discBox = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: false, passes: 2, taps: 10 },
      travelPx: 140,
    });
    assert.equal(discBox.passes, 2);
    assert.equal(discBox.effectiveTaps, expectEven('disc, plain two passes', 2, { b: 1.2 }, 1 / 60));

    // 3. The blur of the other charts (runChartBlurPass): the same contract
    for (const chart of CHARTS.filter((c) => c !== 'disc')) {
      for (const tent of [true, false]) {
        fromRest();
        const res = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
          W: 900, H: 700, dpr: 2, kind: 'H', chart,
          motion: { X: { k: 0, br: 1.0, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent, passes: 2, taps: 12 },
          travelPx: 120,
        });
        assert.equal(res.passes, 2);
        assert.equal(res.effectiveTaps, expectEven(`${chart} tent=${tent}`, 2, { b: 1.0, chart }, 1 / 60));
      }
    }

    // The two lists prepared for Play must not carry over a changed line, pole or
    // a warp that has to go back to a different anchor.
    for (const chart of CHARTS) {
      const run = (br, angle, reprojPsu = null) => {
        fromRest();
        chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
          W: 900, H: 700, dpr: 2, kind: 'H', chart, uhpAngle: angle, reprojPsu,
          motion: { X: { k: 0.01, br, bi: 0.4 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: true, taps: 12 },
          travelPx: 120,
        });
        return recordedPasses.map(({ uniforms: u }) => u.uTapsMat.slice(0, 4 * u.uTaps));
      };
      const first = run(1.31, 0.3), prepared = chain.blurInfo().preparedTaps;
      assert.deepEqual(run(1.31, 0.3), first);
      assert.ok(chain.blurInfo().preparedTaps > prepared);
      assert.notDeepEqual(run(-1.31, 0.3), first);
      if (chart === 'uhp') assert.notDeepEqual(run(1.31, 0.6), first);
      else if (!straightRim(chart)) assert.notDeepEqual(run(1.31, 0.3, [1.1, 0, 0.45, 0]), first);   // (a picture with a straight rim is drawn afresh, never warped from an older one)
      assert.deepEqual(run(1.31, 0.3), first);
    }

    // 4. Euclidean plane, pure translation: every tap on the trailing (+vx, +vy) ray, the moments even over the step
    fromRest();
    const euclidRes = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'E', chart: 'plane', scaleE: 200,
      motion: { X: { k: 0, br: 3.0, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: true, taps: 12 },
      travelPx: 120,
    });
    assert.equal(euclidRes.passes, 2);
    assert.equal(euclidRes.effectiveTaps, expectEven('plane', 2, { b: 3.0, chart: 'plane', scalePx: 200 }, 1 / 60));
    for (const [idx, pass] of recordedPasses.entries()) {
      for (let j = 0; j < pass.uniforms.uTaps; j++) assert.equal(pass.uniforms.uTapsMat[j * 4 + 3], 0, `plane pass ${idx} tap ${j} stays on the ray`);
    }
    //    One pass (a lower tier's budget) lays its taps over the same one step, not over two frames
    fromRest();
    const onePass = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'E', chart: 'plane', scaleE: 200,
      motion: { X: { k: 0, br: 3.0, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, passes: 1, taps: 8, jitter: false },
      travelPx: 120,
    });
    assert.equal(onePass.passes, 1);
    assert.equal(onePass.effectiveTaps, expectEven('plane, one pass', 1, { b: 3.0, chart: 'plane', scalePx: 200 }, 1 / 60));

    // 5. Sub-threshold travel (< 1.5 px) skips motion blur cleanly
    const subThresh = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 0.002, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
    });
    assert.equal(subThresh, false, 'applyBlurToFbo must skip blur below 1.5 px travel');

    // 6. Pure radial wheel/pinch zoom blur (X = 0, zoomLog != 0): two passes over the one zoom step, from the zoom
    //    of the frame before to this one's and no further (until Sat 12 Dec 2026 each pass went 0.70 of the step: 1.4
    //    steps in all), its moments as even in the zoom's logarithm as the others are in time
    fromRest();
    const zoomBlur = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc', zoom: 3.0,
      motion: { X: { k: 0, br: 0, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12, zoomLog: 0.08, zoomTravelPx: 38 },
    });
    assert.equal(zoomBlur.blurred, true);
    assert.equal(zoomBlur.passes, 2);
    assert.equal(recordedPasses.length, 2);
    let zooms = [0];
    for (const [idx, pass] of recordedPasses.entries()) {
      const zSpan = pass.uniforms.uZoomSpan, n = pass.uniforms.uTaps, ph = pass.uniforms.uTapPhase;
      assert.ok(Array.isArray(zSpan), `zoom pass ${idx} sets uZoomSpan`);
      assert.equal(zSpan[0], 0);
      assert.ok(zSpan[1] > 0, `zoom-in pass ${idx} uZoomSpan[1]=${zSpan[1]} > 0`);
      const next = [];
      for (const z of zooms) for (let j = 0; j < n; j++) next.push(z + zSpan[0] + (j + ph) * (zSpan[1] - zSpan[0]) / n);
      zooms = next;
    }
    assert.ok(Math.abs(recordedPasses[0].uniforms.uZoomSpan[1] - 0.08) < 1e-6, 'the first pass covers the zoom step itself');
    assertEvenOver(zooms.sort((x, y) => x - y), 0.08, 'zoom');
    assert.equal(zoomBlur.effectiveTaps, zooms.length);
  } finally {
    page.restore();
  }
});

// The soft end's contract (src/exposure.js): the one-step box averaged once more over a part `soft` of the step,
// behind it. Read from the moments: none ahead of the pose and none beyond (1 + soft) steps, their middle
// (1 + soft) / 2 steps back, and as many of them up to any place as the trapezoid holds of its light, to a fifth of
// the light one moment of the first pass carries (`n1` of them: the most that n1 x n2 moments in rows can follow a
// ramp; 0.17 of it is the worst of every plan from 12.5 to 600 px a frame).
function assertTrapezoid(moments, T, soft, label, n1 = 20) {
  const N = moments.length, e = soft * T;
  assert.ok(moments[0] > 0, `${label}: the first moment (${moments[0]}) is behind the pose`);
  assert.ok(moments[N - 1] < T + e, `${label}: the last moment (${moments[N - 1]}) is inside ${1 + soft} steps`);
  const mean = moments.reduce((a, x) => a + x, 0) / N;
  assert.ok(Math.abs(mean - 0.5 * (T + e)) < 1e-6 * T, `${label}: the middle of the exposure is ${mean / T} steps back, wanted ${0.5 * (1 + soft)}`);
  const lightUpTo = (x) => (x <= e ? (x * x) / (2 * e * T) : x <= T ? (x - 0.5 * e) / T : 1 - ((T + e - x) ** 2) / (2 * e * T));
  let worst = 0;
  moments.forEach((at, k) => { worst = Math.max(worst, Math.abs((k + 0.5) / N - lightUpTo(at))); });
  assert.ok(worst < 0.2 / n1, `${label}: the moments follow the trapezoid's light to ${worst.toFixed(4)} (${(worst * n1).toFixed(3)} of a first-pass moment's)`);
}
// The widest gap between two neighbouring moments, the outermost 2.5 % of them at either end left out: what the
// meter is told of a soft exposure, as its step over `effectiveTaps`.
function widestGapOfMost(moments) {
  const N = moments.length, out = Math.ceil(0.025 * N);
  let widest = 0;
  for (let k = out + 1; k <= N - 1 - out; k++) widest = Math.max(widest, moments[k] - moments[k - 1]);
  return widest;
}
const gcdOf = (a, b) => { while (b) { [a, b] = [b, a % b]; } return a; };

test('a fast frame gets a soft end behind its step: as long as the rule says, never ahead of the pose, never further back than the picture came', () => {
  // The rule is src/exposure.js: on a picture 864 CSS px on its shorter side none up to 12 px a frame and a whole
  // step from 24 (both sizes go by the picture's shorter side), never more than the shutter's frames less one, never
  // more than the step before over this one. The pane's two passes make it by laying the second across 1 + m parts
  // of the first's step instead of one (chain-gl-geom.js, "the soft end of a fast frame's exposure"). His words,
  // Fri 11 Dec 2026: "I want things to look smooth at 60 Hz no matter what the speed is"; and Sat 12 Dec, of frames
  // exposed over an even step at Play x16: "I'm seeing ghosting there" (the sizes were 24 and 72 until then).
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
  const page = swapGlobals({ Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {} } });
  const frameT = 1 / 60;
  let clock = 1000;
  try {
    performance.now = () => clock;
    for (const touch of [false, true]) {
      const { canvas, overlayCanvas, recordedPasses } = makeChainMock();
      page.set({
        document: { createElement: () => canvas },
        window: { devicePixelRatio: 2, matchMedia: (q) => ({ matches: touch && q === '(pointer: coarse)' }) },
      });
      const chain = createChainGL(overlayCanvas);
      assert.ok(chain && chain.isReady());
      const target = chain.getBlurTarget(2160, 1728, 0, 2, 0);
      const who = touch ? 'touch' : 'mouse';
      // A frame of the disc whose picture goes `stepPx` CSS px in its step, a frame after the one before. The pane is
      // 1080 x 864 CSS px unless the frame says otherwise: the shorter side the rule's two sizes are written for.
      const frame = (stepPx, { chart = 'disc', kind = 'H', b = 1.2, motion = {}, late = 1, W = 1080, H = 864 } = {}) => {
        clock += 1000 * frameT * late;
        recordedPasses.length = 0;
        const m = { X: { k: 0, br: b, bi: 0 }, open: Math.max(2, late) * frameT, step: late * frameT, frameT, tent: true, taps: 12, ...motion };
        const res = chain.applyBlurToFbo(target.sharpTex, null, 2 * W, 2 * H, {
          W, H, dpr: 2, kind, chart, scaleE: 200, motion: m, travelPx: stepPx * (m.open / Math.min(m.step, m.open)),
        });
        assert.equal(res.blurred, true);
        assert.equal(res.passes, 2);
        assert.equal(recordedPasses.length, 2);
        const T = Math.min(m.step, m.open), how = { b, chart, scalePx: 200 };
        const n1 = recordedPasses[0].uniforms.uTaps, n2 = recordedPasses[1].uniforms.uTaps;
        const moments = momentsOf(recordedPasses, how);
        // (the second pass's span over the first's pitch: 1 for the box, 1 + m for a soft end of m parts)
        const taus2 = tapTausOf(recordedPasses[1], how);
        const parts = Math.round(((taus2[n2 - 1] - taus2[0]) * n2 / (n2 - 1)) / (T / n1));
        if (chart !== 'plane') {
          assert.equal(recordedPasses[0].uniforms.uTapPhase, 0, 'the first pass lays a moment at the start of each part');
          assert.equal(recordedPasses[1].uniforms.uTapPhase, 0.5, 'the second pass lays its taps in the middle of theirs');
          assert.ok(Math.abs(recordedPasses[0].uniforms.uLabSpan[1] - T) < 1e-9 * T, 'the first pass covers the step itself');
          assert.ok(Math.abs(recordedPasses[1].uniforms.uLabSpan[1] - parts * T / n1) < 1e-9 * T, 'the second pass covers whole parts of it');
        }
        for (const pass of recordedPasses) for (const tau of tapTausOf(pass, how)) assert.ok(tau >= 0, 'no tap stands ahead of the pose');
        return { res, info: chain.blurInfo(), T, n1, n2, m: parts - 1, soft: (parts - 1) / n1, moments, zoom2: recordedPasses[1].uniforms.uZoomSpan };
      };
      const rest = () => chain.setVisible(false);
      const expectBox = (label, fr) => {
        assert.equal(fr.m, 0, `${label}: no soft end`);
        assert.equal(fr.n2, fr.n1 + 1);
        assertEvenOver(fr.moments, fr.T, label);
        assert.equal(fr.res.effectiveTaps, fr.n1 * fr.n2, `${label}: the meter is told every moment`);
        assert.equal(fr.info.effectiveTaps, fr.n1 * fr.n2);
        assert.equal(fr.info.blurSteps, 1, `${label}: the pane says an exposure of one step`);
      };
      const expectSoft = (label, fr, softWanted) => {
        assert.equal(fr.m, Math.round(softWanted * fr.n1), `${label}: a soft end of ${softWanted} of a step, in parts of the first pass`);
        assert.ok(fr.m > 0 && fr.m <= fr.n1);
        assert.equal(fr.moments.length, fr.n1 * fr.n2);
        assert.ok(fr.n2 <= fr.n1 + 1, `${label}: the second pass takes no more taps than the box's (${fr.n2} for ${fr.n1})`);
        assert.equal(gcdOf(fr.n2, 1 + fr.m), 1, `${label}: ${fr.n2} taps across ${1 + fr.m} parts share no factor, so no two moments stand in one place`);
        assertTrapezoid(fr.moments, fr.T, fr.soft, label, fr.n1);
        let widest = 0, least = Infinity;
        for (let k = 1; k < fr.moments.length; k++) { const g = fr.moments[k] - fr.moments[k - 1]; widest = Math.max(widest, g); least = Math.min(least, g); }
        assert.ok(least > 1e-6 * fr.T, `${label}: every moment has a place of its own`);
        // (the moments are read back from the shader's own matrices, single floats: `slack` is their rounding)
        const slack = 2e-6 * fr.T;
        assert.ok(widest <= Math.min(1, (1 + fr.m) / fr.n2) * fr.T / fr.n1 + slack, `${label}: no two neighbours are further apart than a part of the first pass, or the second pass's own taps`);
        // what the meter is told: its step over effectiveTaps is the widest gap among the moments that hold 95 % of the light
        const told = fr.T / fr.res.effectiveTaps, most = widestGapOfMost(fr.moments);
        assert.ok(most <= told + slack, `${label}: the gap told (${told}) covers the widest gap of 95 % of the light (${most})`);
        assert.ok(fr.T / (fr.res.effectiveTaps + 1) < most + slack, `${label}: and is that gap, to a whole count`);
        assert.equal(fr.info.effectiveTaps, fr.res.effectiveTaps);
        assert.ok(Math.abs(fr.info.blurSteps - (1 + fr.m / fr.n1)) < 1e-12, `${label}: the pane says an exposure of ${1 + fr.m / fr.n1} steps (${fr.info.blurSteps})`);
      };

      // eps 0. Up to 12 px a frame (Play x4 on that picture) nothing changes, however long the picture has been moving.
      rest();
      for (const px of [6, 9, 12]) { frame(px); expectBox(`${who}, a steady ${px} px a frame`, frame(px)); }

      // eps 0.5, at 18 px a frame: the first moving frame is the box, the frames after it are soft by half a step.
      rest();
      expectBox(`${who}, the first frame of a fast move`, frame(18));
      const half = frame(18);
      assert.equal(softEnd(18), 0.5);
      expectSoft(`${who}, a steady 18 px a frame`, half, 0.5);
      assert.equal(half.m * 2, half.n1);
      assert.deepEqual([half.n1, half.m, half.n2], [14, 7, 13]);
      expectSoft(`${who}, the frame after`, frame(18), 0.5);

      // eps 1 from 24 px a frame (Play x8 there), and so at Play x16's 48.7: his view of Sat 12 Dec 2026.
      rest();
      frame(24); expectSoft(`${who}, a steady 24 px a frame`, frame(24), 1);
      rest();
      frame(48.73);
      const his = frame(48.73);
      expectSoft(`${who}, Play x16 on the iPad (48.73 px a frame)`, his, 1);
      if (touch) assert.deepEqual([his.n1, his.n2, his.res.effectiveTaps], [24, 21, 100]);

      // The two sizes go by the picture's shorter side. A pane of 700 x 524 (his laptop's window that day) has its
      // whole soft end at 15 px a frame, where the pane of 864 has a quarter of a step; a pane twice as large has none
      // at 15 (the sizes stop growing at a picture a quarter larger: 15 and 30 px).
      rest();
      frame(15, { W: 700, H: 524 }); expectSoft(`${who}, 15 px a frame on a pane of 524`, frame(15, { W: 700, H: 524 }), 1);
      rest();
      frame(15); expectSoft(`${who}, 15 px a frame on a pane of 864`, frame(15), 0.25);
      rest();
      frame(15, { W: 2200, H: 1728 }); expectBox(`${who}, 15 px a frame on a pane of 1728`, frame(15, { W: 2200, H: 1728 }));

      // eps 1, at 100 px a frame (a generator's click at its fastest): a tent of two steps, its middle a step back.
      rest();
      expectBox(`${who}, the first frame of a click`, frame(100));
      const whole = frame(100);
      expectSoft(`${who}, a steady 100 px a frame`, whole, 1);
      assert.equal(whole.m, whole.n1);
      if (touch) assert.deepEqual([whole.n1, whole.n2, whole.res.effectiveTaps], [24, 21, 100]); else assert.deepEqual([whole.n1, whole.n2, whole.res.effectiveTaps], [43, 37, 227]);

      // No further back than the picture came: after a step a quarter as long, a quarter of this one.
      rest();
      frame(25);
      expectSoft(`${who}, 100 px after 25`, frame(100), 0.25);
      // ... and a frame that came a frame late goes twice as far as the one before it: half of its step.
      rest();
      frame(60); frame(60);
      const late = frame(120, { late: 2 });
      assert.ok(Math.abs(late.T - 2 * frameT) < 1e-12);
      expectSoft(`${who}, a late frame`, late, 0.5);

      // Rest takes the soft end away: a frame drawn sharp or a pane hidden, and a wait longer than the pacer's own
      // new start (six frames).
      rest();
      frame(100); expectSoft(`${who}, before rest`, frame(100), 1);
      rest();
      assert.equal(chain.blurInfo().blurSteps, 0, 'a pane at rest says no exposure');
      expectBox(`${who}, the first frame after the pane was hidden`, frame(100));
      expectSoft(`${who}, the frame after that`, frame(100), 1);
      clock += 1000 * 7 * frameT;
      expectBox(`${who}, the first frame after a wait of seven frames`, frame(100));
      clock += 1000 * 4 * frameT;
      expectSoft(`${who}, a frame five frames after the last`, frame(100), 1);

      // A shutter of one frame is the plain box at every speed; a frame and a quarter allows a quarter of a step.
      rest();
      frame(100, { motion: { open: frameT } });
      expectBox(`${who}, shutter 1`, frame(100, { motion: { open: frameT } }));
      rest();
      frame(100, { motion: { open: 1.25 * frameT } });
      expectSoft(`${who}, shutter 1.25`, frame(100, { motion: { open: 1.25 * frameT } }), 0.25);

      // The same exposure in every chart the pane's own shutter draws, and a zoom made over the step goes the same way.
      // (the half-plane's step is its own fastest point's when that is the longer one: a slow drift keeps it under 21 px)
      for (const [chart, kind, b] of [['uhp', 'H', 0.3], ['klein', 'H', 1.0], ['plane', 'E', 3.0]]) {
        rest();
        expectBox(`${who}, ${chart}: the first frame`, frame(21, { chart, kind, b }));
        expectSoft(`${who}, ${chart}: a steady 21 px a frame`, frame(21, { chart, kind, b }), 0.75);
      }
      rest();
      frame(100, { motion: { zoomLog: 0.06 } });
      const zoomed = frame(100, { motion: { zoomLog: 0.06 } });
      expectSoft(`${who}, with a zoom`, zoomed, 1);
      assert.ok(Math.abs(zoomed.zoom2[1] - (1 + zoomed.m) * 0.06 / zoomed.n1) < 1e-9, 'the second pass takes the zoom as far back as the way');

      // What the taps cannot carry is not asked of them: on a touch screen's 24 taps a whole step up to 136 px a frame.
      rest();
      frame(136); expectSoft(`${who}, 136 px a frame`, frame(136), 1);
      rest();
      frame(140);
      const fast = frame(140);
      if (touch) { assert.ok(fast.m < fast.n1 && fast.m >= 0.5 * fast.n1, `touch, 140 px a frame: a soft end of ${fast.soft} of a step`); expectSoft('touch, 140 px a frame', fast, fast.soft); }
      else expectSoft('mouse, 140 px a frame', fast, 1);
    }
  } finally {
    if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now;
    page.restore();
  }
});

test('createDisc exposes disc.lodState() tracking full vs coarse-collar/drs/domain-stretch quality transitions', async () => {
  const { createDisc } = await import('../src/disc.js');
  const make2dCtx = () => ({
    setTransform: () => {}, clearRect: () => {}, save: () => {}, restore: () => {},
    beginPath: () => {}, arc: () => {}, rect: () => {}, clip: () => {}, fill: () => {},
    stroke: () => {}, fillRect: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {},
    quadraticCurveTo: () => {}, drawImage: () => {}, setLineDash: () => {},
  });
  const mkCanvas = () => fakeCanvas({
    ctx2d: make2dCtx, width: 800, height: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
  });
  const page = swapGlobals({
    Path2D: class {
      moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
    },
    document: { createElement: () => mkCanvas() },
    window: { devicePixelRatio: 2, addEventListener: () => {}, matchMedia: () => ({ matches: false }) },
  });
  try {
    const D = createDisc(mkCanvas());
    assert.equal(typeof D.lodState, 'function');
    const s0 = D.lodState();
    assert.equal(s0.reduced, false);
    assert.equal(s0.source, 'full');
    assert.equal(s0.scale, 1);
    assert.equal(s0.ppt, 1);

    const fastCollar = [];
    fastCollar.fast = true;
    D.draw({
      kind: 'H', scene: { cones: [], lines: [], rims: [], funnels: [] },
      collar: fastCollar, colors: [], lod: 0, drsTier: 0,
    });
    const sCoarse = D.lodState();
    assert.equal(sCoarse.reduced, true);
    assert.equal(sCoarse.coarseCollar, true);
    assert.ok(sCoarse.source.includes('coarse-collar'), `expected coarse-collar in source, got ${sCoarse.source}`);

    D.draw({
      kind: 'H', scene: { cones: [], lines: [], rims: [], funnels: [] },
      collar: [], colors: [], lod: 0, drsTier: 0,
    });
    const sFull = D.lodState();
    assert.equal(sFull.reduced, false);
    assert.equal(sFull.coarseCollar, false);
    assert.equal(sFull.source, 'full');
  } finally {
    page.restore();
  }
});

test('buildHypFillMeshData triangulates off pebbles bands with short curvature-conforming hyperbolic edges across all lengths and twists', async () => {
  const { makeModel, setLen, setTw } = await import('../src/model.js');
  const { scene } = await import('../src/pattern.js');
  const { printOf } = await import('../src/prints.js');
  const { buildHypFillMeshData } = await import('../src/chain-gl-geom.js');

  const hypDist = (a, b) => {
    const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
    return ch > 1 ? Math.acosh(ch) : 0;
  };
  for (const L1 of [1.2, 2.0, 4.0, 5.5]) {
    const m = makeModel('off');
    setLen(m, 1, L1);
    for (const tw of [-0.45, -0.2, 0.0, 0.25, 0.48]) {
      setTw(m, 1, tw);
      const sc = scene(m, 3.6);
      const pr = printOf(m, sc.starts, 'pebbles');
      for (const key of ['c1-', 'c1+', 'c2', 'c3']) {
        const body = pr[key][0];
        assert.ok(body.half > 0 && body.length === 2 * body.half, `off L1=${L1} tw=${tw} ${key}: open strip body`);
        const mesh = buildHypFillMeshData(body);
        assert.ok(mesh.vertCount > 0 && mesh.vertCount % 3 === 0, `${key}: valid triangle mesh`);
        let maxHypEdge = 0;
        const d = mesh.data;
        for (let i = 0; i < mesh.vertCount; i += 3) {
          const v0 = [d[i * 8], d[i * 8 + 1], d[i * 8 + 2]];
          const v1 = [d[(i + 1) * 8], d[(i + 1) * 8 + 1], d[(i + 1) * 8 + 2]];
          const v2 = [d[(i + 2) * 8], d[(i + 2) * 8 + 1], d[(i + 2) * 8 + 2]];
          for (const v of [v0, v1, v2]) {
            assert.ok(v.every(Number.isFinite), `${key}: finite vertex`);
            const norm = v[2] * v[2] - v[0] * v[0] - v[1] * v[1];
            assert.ok(Math.abs(norm - 1) < 1e-4 * v[2] * v[2], `${key}: vertex stays on hyperboloid (${norm})`);
          }
          // Interior triangles (alpha=1 on all 3 verts) must have short hyperbolic edges (no giant chords!)
          if (d[i * 8 + 7] > 0.5 && d[(i + 1) * 8 + 7] > 0.5 && d[(i + 2) * 8 + 7] > 0.5) {
            maxHypEdge = Math.max(maxHypEdge, hypDist(v0, v1), hypDist(v1, v2), hypDist(v2, v0));
          }
        }
        assert.ok(maxHypEdge < 0.42, `off L1=${L1} tw=${tw} ${key}: maxHypEdge=${maxHypEdge.toFixed(3)} < 0.42`);
      }
    }
  }

  // Closed hyperbolic pebbles (e.g. 237) also keep bounded hyperbolic triangle edge lengths
  const m237 = makeModel('237');
  const pr237 = printOf(m237, scene(m237, 3.6).starts, 'pebbles');
  for (let f = 0; f < pr237.length; f++) {
    const body = pr237[f][0];
    const mesh = buildHypFillMeshData(body);
    assert.ok(mesh.vertCount > 0);
    let maxHypEdge = 0;
    const d = mesh.data;
    for (let i = 0; i < mesh.vertCount; i += 3) {
      if (d[i * 8 + 7] > 0.5 && d[(i + 1) * 8 + 7] > 0.5 && d[(i + 2) * 8 + 7] > 0.5) {
        const v0 = [d[i * 8], d[i * 8 + 1], d[i * 8 + 2]];
        const v1 = [d[(i + 1) * 8], d[(i + 1) * 8 + 1], d[(i + 1) * 8 + 2]];
        const v2 = [d[(i + 2) * 8], d[(i + 2) * 8 + 1], d[(i + 2) * 8 + 2]];
        maxHypEdge = Math.max(maxHypEdge, hypDist(v0, v1), hypDist(v1, v2), hypDist(v2, v0));
      }
    }
    assert.ok(maxHypEdge < 0.40, `237 cone ${f}: maxHypEdge=${maxHypEdge.toFixed(3)} < 0.40`);
  }
});

test('a layered canvas keeps the trailing exposure when the blur budget drops', () => {
  const frameT = 1 / 60;
  for (const kind of ['H', 'E']) {
    const motion = { kind, frameT, open: 2 * frameT, step: frameT, tent: true, keepTent: true, taps: 12 };
    for (const kTaps of [6, 8]) {
      const opts = { kTaps, kPasses: 1, adaptive: true, isTouch: true };
      const p = resolveBlurPlan(motion, 16, opts);
      assert.equal(p.passes, 2);
      assert.equal(p.jitter, false);
      assert.equal(p.span, frameT, 'the two passes cover the one step');
      assert.equal(p.tentT, p.span, 'and the fluid reads that span under its old name');
      assert.equal(p.taps2, p.taps1 + 1);
      assert.ok(p.taps1 + p.taps2 <= kTaps);
      assert.equal(resolveBlurPlan({ ...motion, keepTent: false }, 16, opts).passes, 1);
      assert.equal(resolveBlurPlan(motion, 16, { ...opts, allowTent: false }).passes, 1);
    }
    const opts = { kTaps: 12, kPasses: 2, adaptive: true };
    assert.deepEqual(resolveBlurPlan(motion, 16, opts), resolveBlurPlan({ ...motion, keepTent: false }, 16, opts));
  }
});

test('a fast flat fling keeps an even shutter when the tier drops or the frame runs late', () => {
  const frameT = 1 / 60;
  for (const [kTaps, kPasses, passes] of [[6, 1, 0], [8, 1, 0], [12, 2, 1]]) {
    for (const keepTent of [false, true]) for (const step of [frameT, 2 * frameT]) {
      for (const ahead of [0.5, 1, 2]) for (const distance of [8.05, 11, 17, 26, 44, 81, 140, 230, 320]) {
        const motion = { kind: 'E', frameT, step, open: ahead * step, tent: true, keepTent, passes, taps: 8 };
        const span = Math.min(step, motion.open);
        const p = resolveBlurPlan(motion, distance * motion.open / span, { kTaps, kPasses, adaptive: true, isTouch: true });
        assert.equal(p.passes, 2);
        assert.equal(p.span, span);
        assert.equal(p.jitter, false);
        const moments = p.taps1 * p.taps2;
        assert.ok(moments >= Math.min(256, distance), `${moments} over ${distance} px`);
        assert.ok(p.taps1 + p.taps2 <= Math.min(32, Math.ceil(2 * Math.sqrt(distance)) + 1));
      }
    }
  }
});

test('late shader warm-up preserves the chart targets prepared for motion, including after context restore', async (t) => {
  const { pick } = await import('../tools/lib/devices.mjs');
  const { viewport, dpr } = pick('ipad-safari')[0];
  const { canvas, overlayCanvas } = makeChainMock();
  const listeners = {};
  canvas.addEventListener = (event, cb) => { listeners[event] = cb; };
  const page = swapGlobals({ document: { createElement: () => canvas } });
  t.after(page.restore);
  let onReady;
  const chain = createChainGL(overlayCanvas, { asyncCompile: true, onReady: () => onReady() });
  const w = viewport.width * dpr, h = viewport.height * dpr;
  const targets = () => [0, 1, 2].map(tier => ({ ...chain.getBlurTarget(w, h, tier, dpr) }));
  for (const restore of [false, true]) {
    const ready = new Promise(resolve => { onReady = resolve; });
    if (restore) {
      listeners.webglcontextlost({ preventDefault() {} });
      listeners.webglcontextrestored();
    }
    assert.equal(chain.isInitialized(), false);
    chain.prepare2DTargets(w, h, w, h, dpr);
    assert.equal(chain.prewarmAll(w, h, dpr), false);
    const before = targets();
    assert.deepEqual([before[0].w, before[0].h], [w, h]);
    await ready;
    assert.equal(chain.isInitialized(), true);
    assert.equal(chain.prewarmAll(w, h, dpr), true);
    const after = targets();
    for (const [tier, slot] of after.entries()) {
      for (const key of ['w', 'h', 'sharpTex', 'tmpTex', 'sharpFbo', 'tmpFbo']) {
        assert.equal(slot[key], before[tier][key], `tier ${tier} ${key}`);
      }
    }
    const rotated = chain.getBlurTarget(h, w, 0, dpr);
    assert.deepEqual([rotated.w, rotated.h], [h, w]);
    assert.notEqual(rotated.sharpTex, before[0].sharpTex);
  }
});

// (Thu 24 Dec 2026, the second reader of the Surface's own loss, test/stage-warm.test.js: fourteen to sixteen such refusals in Chrome and in WebKit at every
// return, and the page's own look for errors, page-meter.js glErrorCheckTask, takes one that nobody has asked for as a fault of the picture)
test('what the painter made before a loss is let go of while the context is away: once it is back, not even a delete of it is asked', async (t) => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const { canvas, overlayCanvas } = makeChainMock(), gl = canvas.getContext('webgl2'), heard = {}, made = [], old = new Set(), refused = [];
  for (const kind of ['Program', 'VertexArray', 'Buffer', 'Texture', 'Framebuffer']) {
    const make = gl[`create${kind}`];
    gl[`create${kind}`] = (...a) => { const it = make(...a); made.push(it); return it; };
    gl[`delete${kind}`] = (it) => { if (old.has(it)) refused.push(kind); };
  }
  canvas.addEventListener = (what, f) => { heard[what] = f; };
  const page = swapGlobals({ document: { createElement: () => canvas } });
  t.after(page.restore);
  const chain = createChainGL(overlayCanvas, { asyncCompile: true });
  const there = async () => { for (let i = 0; i < 8; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); } };
  const ball = () => chain.warmSpherePass({ W: 900, H: 700, dpr: 1, onBall: true });
  chain.prepare2DTargets(900, 700, 900, 700, 1);
  await there(); ball(); await there();
  assert.equal(ball(), true);

  heard.webglcontextlost({ preventDefault() {} });                         // (while it is away a delete is asked of nobody, and says nothing)
  for (const it of made) old.add(it);
  heard.webglcontextrestored();
  await there(); ball(); await there();
  assert.deepEqual([ball(), refused], [true, []]);
});

// A ball that is on the screen while the programs are still being made (Tue 22 Dec 2026): its picture comes to rest 180 ms
// after the load, the page asks once for what the ball's other views need, and on a slow start that was before any program
// was there. Nobody asked again: the first press on Peirce's square, Lee's triangle or Mercator's strip showed a frame or
// more of the canvas's own picture, with bands of other widths, in one load of three (clean main too).
test('what a ball asks to have warmed before the programs are there is warmed when they come; a flat picture\'s is not', async (t) => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const linked = async (asks) => {
    const { canvas, overlayCanvas } = makeChainMock(), gl = canvas.getContext('webgl2');
    const page = swapGlobals({ document: { createElement: () => canvas } });
    try {
      let n = 0, told = 0;
      const link = gl.linkProgram; gl.linkProgram = (...a) => { n++; return link.apply(gl, a); };
      const chain = createChainGL(overlayCanvas, { asyncCompile: true, onReady: () => { told++; } });
      chain.prepare2DTargets(900, 700, 900, 700, 1);                       // (the canvas is made, and its programs begun)
      const early = asks.map((onBall) => chain.warmSpherePass({ W: 900, H: 700, dpr: 1, onBall }));
      for (let i = 0; i < 8; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
      const before = n, again = chain.warmSpherePass({ W: 900, H: 700, dpr: 1, onBall: true });
      for (let i = 0; i < 8; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
      return { early, before, more: n - before, again, told };
    } finally { page.restore(); }
  };
  const ball = await linked([true]), flat = await linked([false]), left = await linked([true, false]);
  assert.deepEqual([ball.early, flat.early], [[false], [false]], 'both came too early');
  assert.ok(ball.again === true && ball.more === 0, `everything a ball's views need was there: ${ball.more} programs were still to make`);
  assert.ok(ball.told >= 3, `the page is told of each batch: ${ball.told}`);
  assert.ok(flat.more >= 8, `a flat picture makes none of them by itself: ${flat.more} were still to make`);
  assert.equal(left.more, flat.more, 'and a ball that was left before they came makes none either');
});

// His ask of Wed 23 Dec 2026, 12:40 ("drops in frames, hitches"): the painter's context was opened in the first picture that
// wanted it, and that waits for whatever the card is at, 5 to 380 ms. The pane is told now, and opens it between two pictures.
test('the first picture that wants the painter opens no context and links nothing: its owner is told, and opens it in a turn of its own', async (t) => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const { canvas, overlayCanvas } = makeChainMock(), gl = canvas.getContext('webgl2'), link = gl.linkProgram;
  let opened = 0, links = 0, wanted = 0, drew = 0, unsent = 0;
  canvas.getContext = () => { opened++; return gl; };
  gl.linkProgram = (...a) => { links++; return link.apply(gl, a); };
  for (const name of ['drawArrays', 'drawArraysInstanced']) { const was = gl[name]; gl[name] = (...a) => { drew++; unsent++; return was.apply(gl, a); }; }
  gl.flush = () => { unsent = 0; };
  const page = swapGlobals({ document: { createElement: () => canvas }, HTMLCanvasElement: class {}, WebGL2RenderingContext: class {} });
  t.after(page.restore);
  Object.setPrototypeOf(overlayCanvas, HTMLCanvasElement.prototype);                 // (the page's own: a test's stand-in has it opened at once)
  const chain = createChainGL(overlayCanvas, { asyncCompile: true, onWanted: () => { wanted++; } });
  const picture = [chain.getGL(), chain.getBlurTarget(900, 700, 0, 1), chain.prepareChartShutter(), chain.prepareFields()];
  assert.deepEqual([picture, opened, links, wanted], [[null, null, false, null], 0, 0, 4]);
  assert.deepEqual([chain.open(), opened, chain.getGL() === gl], [true, 1, true]);
  await shaderCompile.whenIdle();
  await new Promise((done) => { setTimeout(done, 5); });                              // (the turn after it has their first draws)
  assert.ok(chain.isInitialized() && drew > 10); assert.equal(unsent, 0, 'and sent: a canvas that is not shown yet keeps them until its first picture, and that one waited');
  // (and of the programs that not every picture needs: they are begun by the picture that asks, and made after it)
  const core = links;
  assert.deepEqual([chain.prepareChartShutter(), chain.prepareFields(), links - core], [false, null, 0]);
  await shaderCompile.whenIdle();
  assert.deepEqual([chain.prepareChartShutter(), chain.prepareFields(), links - core, wanted], [true, true, 4, 4]);
});

// The same ask. Some 24 of its programs were drawn with for the first time in one step, 1.0 to 1.25 s of the card on an M5 that had never
// seen them: nothing of any page was shown meanwhile, and the page stood for all of it in the next question that anybody asked.
const NAME_OF = new Map(Object.entries({ ...STRANDS, ...SHEETS, ...FLATS }).filter(([name]) => name.endsWith('_FS')).map(([name, text]) => [text, name.slice(0, -3).toLowerCase()]));
/** A painter on a card that never saw its programs, by a clock that goes on as it is asked: `turns`, what was drawn for the first time between two fences, and the ms of it, as on an M5; `links`, the programs it was given, by name.
 * Its canvas is a test's own, whose context is there at once; or, with `onWanted`, one of the page, which opens it after the pane has told of its picture. */
function onColdCard(t, opts = {}) {
  const { canvas, overlayCanvas } = makeChainMock(), gl = canvas.getContext('webgl2'), listeners = {}, watch = watchFirstDraws(gl), turns = [], links = [], length = new Map();
  let text = '';
  const page = swapGlobals({ document: { createElement: () => canvas }, ...(opts.onWanted && { HTMLCanvasElement: class {}, WebGL2RenderingContext: class {} }) }), clock = performance.now.bind(performance);
  let ahead = 0;
  t.after(page.restore);
  if (opts.onWanted) Object.setPrototypeOf(overlayCanvas, HTMLCanvasElement.prototype);
  t.mock.method(performance, 'now', () => clock() + ahead);
  canvas.addEventListener = (event, cb) => { listeners[event] = cb; };
  gl.shaderSource = (_, it) => { if (!/gl_Position/.test(it)) text = it; };
  gl.attachShader = (program) => { length.set(program, text.length); };
  gl.linkProgram = () => { links.push(NAME_OF.get(text) ?? 'copy'); };
  const next = () => {
    const drew = watch.take(), ms = drew.reduce((sum, { prog }) => sum + 0.008 * length.get(prog), 0);
    if (drew.length) turns.push({ drew, ms });
    return ms;
  };
  Object.assign(gl, {
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, deleteSync() {},
    fenceSync: () => ({ at: performance.now() + next() }), clientWaitSync: (fence) => { if (performance.now() >= fence.at) return 3; ahead += 20; return 2; },
  });
  return { gl, turns, next, links, listeners, chain: createChainGL(overlayCanvas, { asyncCompile: true, ...opts }) };
}
const QUOTIENT = { kind: 'H', chart: 'disc', cones: [{}], lines: [{}] };
const BY_TILE = { kind: 'H', chart: 'disc', cones: [{}], collar: Object.assign([[{}]], { byTile: true }) }, WEAVE = { kind: 'H', chart: 'disc', weave: [{}], woven: [{}] };
const isMade = async (chain) => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  for (let i = 0; i < 8 && !chain.isInitialized(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
};

test('the painter\'s first draws are made one at a time, those that the picture needs and no more before it is ready; the rest while the page rests, and none on a canvas that is shown', async (t) => {
  const { gl, turns, next, chain } = onColdCard(t), box = {}, had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box[k] ?? null, setItem(k, v) { box[k] = v; } }, configurable: true, writable: true });
  t.after(() => { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; });
  chain.foresee?.(QUOTIENT);
  chain.open();
  await isMade(chain);
  next();
  assert.ok(chain.isReady() && chain.isInitialized());
  const isShort = ({ drew, ms }) => drew.length === 1 || ms < 50, told = () => turns.map(({ drew, ms }) => `${drew.length} in ${Math.round(ms)}`).join(', ');
  assert.ok(turns.every(isShort), `one between two fences, or as many as take some 40 ms: ${told()}`);
  const into = (drew) => drew.reduce((n, { into: kind }) => { const k = { canvas: 'canvas', [gl.RGBA8]: 'shown', [gl.SRGB8_ALPHA8]: 'light' }[kind]; return { ...n, [k]: (n[k] || 0) + 1 }; }, {});
  const row = turns.flatMap(({ drew }) => drew);
  assert.deepEqual(into(row), { canvas: 4, shown: 3, light: 3 }, 'its ground, cones and lines on the canvas and as they move; the shutter of its chart, and the two copies');
  assert.equal(new Set(JSON.parse(box['orbiflow.card'] || '{}').met).size, row.length, 'each is known to the next visit, by a name of its own (first-draw.js, createMet)');

  chain.setVisible(true);                                                             // (its first picture is up)
  turns.length = 0;
  for (const until = performance.now() + 9000; chain.firstDraw() && performance.now() < until;) await new Promise((r) => setTimeout(r, 4));
  next();
  const rest = turns.flatMap(({ drew }) => drew);
  assert.ok(turns.every(isShort), told());
  assert.ok(rest.length > 20 && rest.every(({ into: kind }) => kind !== 'canvas'), `${rest.length} more, and the browser would have shown an empty canvas`);
});

// (in Safari's engine on an M4 the band was pressed, two seconds went by, and the first move of a finger there stood for 295 ms)
test('the other charts\' shutters come first at rest, and what they draw on the canvas under a picture that lies over it: a hand\'s first move in another chart waits for neither', async (t) => {
  let asked = 0, hand = false;
  const { gl, turns, next, chain } = onColdCard(t, { onReady: () => { asked++; }, isUnderHand: () => hand }), kindsOf = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => into)); };
  chain.foresee(QUOTIENT);
  chain.open();
  await isMade(chain);
  chain.setVisible(true);
  kindsOf();
  const rest = async () => { for (const until = performance.now() + 9000; chain.firstDraw() && performance.now() < until;) await new Promise((r) => setTimeout(r, 4)); };
  const paint = () => {                                                                // (what is drawn for the first time before each time that the canvas is wiped: a first draw wipes its own pixel, the picture all of it)
    const { clear } = gl, laid = [];
    gl.clear = (...a) => { laid.push(...kindsOf(), 'wiped'); return clear.apply(gl, a); };
    assert.ok(chain.render({
      W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'H', chart: 'disc', ground: '#000000', edge: '#333944', ink: '#dddddd', ribbon: 0.075, collar: [], byF: [], rims: [],
      colors: ['#335588', '#cc6622'], selC: new Set(), selK: new Set(), n: 2, orders: [2, 3], cones: [], lines: [], sceneR: 4, motion: null, drsTier: 0,
    }));
    gl.clear = clear;
    return laid.slice(0, 3);
  };
  asked = 0;
  assert.ok(chain.firstDraw());
  assert.deepEqual(kindsOf(), [String(gl.SRGB8_ALPHA8)], 'the shutter of the other charts, into a picture in light');
  await rest();
  assert.equal(asked, 1, 'and the page is asked for its picture, once');
  assert.ok(!kindsOf().includes('canvas'), 'nothing is drawn on the canvas by itself');
  hand = true;
  assert.deepEqual([paint()[0], chain.firstDraw(), kindsOf().length], ['wiped', true, 0], 'under a hand nothing is made, there or elsewhere');
  hand = false;
  assert.deepEqual(paint(), ['canvas', 'wiped', 'wiped'], 'at rest it is, and the picture lies over it');
  await rest();
  // (Mon 28 Dec 2026: it asked for a picture of its own, and a page at rest was drawn once more for a surface that was not there)
  assert.deepEqual([paint()[0], chain.firstDraw(), asked], ['wiped', false, 1], 'the flat plane\'s asks for none');
  chain.foresee({ kind: 'E', chart: 'plane', cones: [{}] });
  await rest();
  assert.deepEqual([paint(), paint()[0], chain.firstDraw(), asked], [['canvas', 'wiped', 'wiped'], 'wiped', false, 2], 'until such a surface is up');
  const { shaderCompile } = await import('../src/shader-compile.js');
  chain.prepareChartShutter();                                                         // (the projective chart's and Riemann's sphere's, begun once a flat pattern is up)
  for (let i = 0; i < 4; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
  await rest();
  assert.deepEqual([kindsOf(), paint(), chain.firstDraw()], [[String(gl.SRGB8_ALPHA8)], ['canvas', 'wiped', 'wiped'], false], 'and theirs too');
});

// (3333's Clocks, which turn by themselves and never rest, pressed into Klein's chart: the first move of a finger there stood for 275 ms by the
// times of an M5, on each visit until one had come. On the live page of that day everything had been made as it opened, in one go)
test('the shutter of a chart that comes up is made between its pictures, though the page does not rest, and not under a hand: the first move finds it', async (t) => {
  let asked = 0, hand = false;
  const { gl, turns, next, chain } = onColdCard(t, { onReady: () => { asked++; }, isUnderHand: () => hand }), light = String(gl.SRGB8_ALPHA8);
  const kindsOf = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => into)); };
  /** What is drawn for the first time in the next quarter of a second, or until there are `n`. */
  const made = async (n = 9) => { const all = []; for (const until = Date.now() + 250; all.length < n && Date.now() < until;) { await new Promise((r) => setTimeout(r, 5)); all.push(...kindsOf()); } return all; };
  chain.foresee(QUOTIENT);
  chain.open();
  await isMade(chain);
  kindsOf();
  chain.prepareShutter('H', 'disc');
  chain.prepareShutter('S', 'disc');
  assert.deepEqual(await made(), [], 'the disc\'s was made with the picture that was up, and a ball has none here');
  hand = true;
  chain.prepareShutter('H', 'klein');
  assert.deepEqual(await made(), [], 'none under a hand');
  hand = false;
  assert.deepEqual(await made(2), [light, 'canvas'], 'the other charts\', into the picture in light and, where nothing is shown yet, onto the canvas');
  assert.deepEqual(await made(), [], 'and nothing else: the rest is for a page that rests');
  chain.setVisible(true);
  asked = 0;
  chain.prepareShutter('E', 'plane');
  assert.deepEqual([await made(), asked], [[light], 1], 'on a canvas that is shown it waits for the pane\'s next picture, which is asked for');
});

// (chain-gl-kept.js: it is a program apart from the painter's own, which is begun once a hyperbolic picture is up. Its first draw onto a canvas that is shown is asked for by the names that a press asks by)
test('the program that a flick is averaged by is drawn with before one comes: into a picture in light in a turn of its own, and on a canvas that is shown under the next picture at rest', async (t) => {
  let asked = 0;
  const { shaderCompile } = await import('../src/shader-compile.js'), { gl, turns, next, chain } = onColdCard(t, { onReady: () => { asked++; } }), light = String(gl.SRGB8_ALPHA8), took = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => into)); };
  const rest = async () => { for (const until = performance.now() + 9000; chain.firstDraw() && performance.now() < until;) await new Promise((r) => setTimeout(r, 4)); }, paint = () => assert.ok(chain.render({
    W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'H', chart: 'disc', ground: '#000000', edge: '#333944', ink: '#dddddd', ribbon: 0.075, collar: [], byF: [], rims: [],
    colors: ['#335588', '#cc6622'], selC: new Set(), selK: new Set(), n: 2, orders: [2, 3], cones: [], lines: [], sceneR: 4, motion: null, drsTier: 0,
  }));
  chain.foresee(QUOTIENT);
  chain.open();
  await isMade(chain);
  for (let i = 0; i < 5; i++) { paint(); await rest(); }                                 // (all else that a page at rest makes)
  took(); asked = 0;
  chain.prepareShutter('H', 'disc');
  for (let i = 0; i < 12 && !asked; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 20)); }
  assert.deepEqual([took(), asked, chain.firstDraw()], [[light], 1, false], 'the pane is asked for its picture');
  paint();
  await rest();
  assert.deepEqual([took(), chain.firstDraw()], [['canvas'], false], 'and lays it over the draw');
});

// (out of the running Jets the painter had made nothing until Sun 27 Dec 2026, and out of a print at rest each program that the new print did not share with it was drawn with first under the first move of a hand)
test('for a press that is near only what a print at rest waits for is drawn with, those of the short list first; and once that print is up, what it needs as it moves, though the page has not rested', async (t) => {
  const { firstOfPress } = await import('../src/plan-pane.js');
  const { gl, turns, next, chain } = onColdCard(t), kinds = { canvas: 'canvas', [gl.RGBA8]: 'shown', [gl.SRGB8_ALPHA8]: 'light' }, taken = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => kinds[into])); };
  chain.foresee({ kind: '', alone: true });                                             // (the Jets, with no mark over them)
  chain.open();
  await isMade(chain);
  assert.deepEqual(taken(), [], 'they need none of it');
  const forPress = async (how) => { for (const until = Date.now() + 3000; chain.firstDraw(firstOfPress({ kind: 'H', chart: 'disc', ...how })) && Date.now() < until;) await new Promise((r) => setTimeout(r, 4)); return taken(); };
  assert.deepEqual(await forPress(), Array(5).fill('canvas'), 'the ground, the Weave\'s two and the Quotient\'s two');
  assert.deepEqual([await forPress(), await forPress({ whole: true })], [[], ['canvas', 'canvas', 'canvas', 'canvas', 'light', 'light', 'light']], 'no more; and with the long list open its bands, its figures and the marks over them on the canvas, and the ground, the bands and the figures in the picture of one piece, for the painter that folds it');
  // (the Quotient is pressed)
  chain.foresee({ kind: 'H', chart: 'disc', collar: Object.assign([[{}]], { byTile: true }) });
  chain.setVisible(true);
  chain.prepareShutter('H', 'disc');
  const made = []; for (const until = Date.now() + 3000; made.length < 6 && Date.now() < until;) { await new Promise((r) => setTimeout(r, 5)); made.push(...taken()); }
  assert.deepEqual(made, ['shown', 'shown', 'shown', 'light', 'light', 'light'], 'its three programs into a picture that moves, its shutter and the two copies: what that one draws on the canvas waits for the next picture');
  assert.ok(chain.hasFirstDraws(), 'and the rest is for a page that rests');
});

// (n-1229-164402, and what its mend left: the Weave out of the flat Quotient had the 2D canvas's picture for two to thirteen pictures, for no print was ever drawn with ahead at rest. Such a draw wipes the canvas, and the page had to be asked for its picture)
test('at rest what the short list is drawn with has its first draws onto the canvas that is shown, each under the picture that stands, which is painted over it at once: then a press of any of them is drawn by the card in its first picture', async (t) => {
  const { firstOfPress, linkedForPress } = await import('../src/plan-pane.js'), { metBefore, theLinks } = await import('../src/card-programs.js'), { thePace } = await import('../src/first-draw.js'), known = new Set();
  t.mock.method(theLinks, 'isBeside', () => true);
  t.mock.method(thePace, 'isKept', () => false);                                         // (a card that is new to all of them: what is looked at below is off its line before the fence)
  t.mock.method(metBefore, 'add', (keys) => { for (const key of keys) known.add(key); });
  let asked = 0, hand = false, again = 0;
  const { gl, turns, next, chain } = onColdCard(t, { onReady: () => { asked++; }, isUnderHand: () => hand }), taken = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => into)); };
  const flat = { W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'E', chart: 'disc', ground: '#000000', edge: '#333944', ink: '#dddddd', ribbon: 0.075, collar: [], byF: [], rims: [], colors: ['#335588'], selC: new Set(), selK: new Set(), n: 1, orders: [2], cones: [], lines: [], sceneR: 4, motion: null, drsTier: 0 };
  chain.foresee({ kind: 'E', chart: 'plane' });                                          // (its ground alone)
  chain.open();
  await isMade(chain);
  assert.ok(chain.render(flat));
  assert.ok(chain.hasPicture());
  taken(); asked = 0;
  const { clear } = gl, row = [];
  gl.clear = (...a) => { row.push(...taken().map((into) => `drawn on ${into}`), 'wiped'); return clear.apply(gl, a); };
  // (as the pane has it: disc.js, paintAgain)
  const paintAgain = (under) => { again++; row.length = 0; under(); chain.redraw(); assert.deepEqual([row[0], row[1], row.length > 2], ['drawn on canvas', 'wiped', true], 'the draw, its own pixel wiped, and the picture over it, in one go'); return true; };
  const rests = async () => { for (const until = Date.now() + 5000; chain.firstDraw(firstOfPress({ kind: 'E', chart: 'plane' }), { links: linkedForPress({ kind: 'E', chart: 'plane' }), paintAgain }) && Date.now() < until;) await new Promise((r) => setTimeout(r, 4)); };
  hand = true;
  assert.deepEqual([chain.firstDraw(firstOfPress({ kind: 'E', chart: 'plane' }), { links: linkedForPress({ kind: 'E', chart: 'plane' }), paintAgain }), again], [true, 0], 'none under a hand');
  hand = false;
  await rests();
  assert.deepEqual([again, asked], [5, 0], 'the Weave\'s two, the flat Quotient\'s mesh, and the two of the other prints, a picture painted again for each; and the page is asked for none');
  assert.equal([...known].filter((key) => key.endsWith('canvas')).length, 5 + 2, 'and the next visit knows of them, as of what was made for the picture itself: its ground, and what its shutter draws there');
  // each print of the short list, pressed: it is drawn by the card at once
  for (const [name, told] of [['the Weave', { weave: [{}] }], ['the Kagome', { weave: [{}], woven: true }], ['the Quotient', { collar: Object.assign([[{}]], { ofNone: false }) }]]) {
    chain.foresee({ kind: 'E', chart: 'plane', ...told });
    assert.ok(chain.isReady(), name);
  }
  // … and where nobody can paint it again the page is asked, as before
  chain.foresee({ kind: 'H', chart: 'disc', cones: [{}] });
  await isMade(chain); for (const until = Date.now() + 5000; !chain.isReady() && Date.now() < until;) await new Promise((r) => setTimeout(r, 5));
  chain.setVisible(true); asked = 0;
  chain.firstDraw(firstOfPress({ kind: 'H', chart: 'disc' }), { links: linkedForPress({ kind: 'H', chart: 'disc' }), paintAgain: () => false });
  for (const until = Date.now() + 5000; !asked && Date.now() < until;) { chain.firstDraw(firstOfPress({ kind: 'H', chart: 'disc' }), { links: linkedForPress({ kind: 'H', chart: 'disc' }), paintAgain: () => false }); await new Promise((r) => setTimeout(r, 4)); }
  assert.equal(asked, 1);
});
test('and where the system has kept what is built of them they go under a picture or two, as much source under each as the longest of them has, and a press that comes before that waits for none of them', async (t) => {
  const { firstOfPress, linkedForPress } = await import('../src/plan-pane.js'), { thePace } = await import('../src/first-draw.js');
  let isKept = true;
  t.mock.method(thePace, 'isKept', () => isKept);
  const { gl, turns, next, chain } = onColdCard(t), kinds = { canvas: 'canvas', [gl.RGBA8]: 'shown', [gl.SRGB8_ALPHA8]: 'light' }, taken = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew.map(({ into }) => kinds[into])); };
  chain.foresee({ kind: 'E', chart: 'plane' });
  chain.open();
  await isMade(chain);
  chain.setVisible(true);
  taken();
  const upTo = async (step) => { for (const until = Date.now() + 3000; step() && Date.now() < until;) await new Promise((r) => setTimeout(r, 4)); return taken(); };
  assert.deepEqual(await upTo(chain.linkAll), [], 'linked, and drawn with by nobody yet');
  chain.foresee({ kind: 'E', chart: 'plane', weave: [{}] });
  assert.ok(chain.isReady(), 'the Weave, pressed now, is the card\'s: its first draw is made in its first picture');
  isKept = false;
  chain.foresee({ kind: 'E', chart: 'plane', weave: [{}] });
  assert.ok(chain.isReady(), 'and it stays the card\'s, whatever the page thinks of the card\'s pace a moment later');
  isKept = true;
  let again = 0;
  const rests = (how) => upTo(() => chain.firstDraw(firstOfPress({ kind: 'E', chart: 'plane', ...how }), { links: linkedForPress({ kind: 'E', chart: 'plane' }), paintAgain(under) { again++; under(); return true; } }));
  assert.deepEqual([await rests(), again], [Array(4).fill('canvas'), 2], 'those of the short list but the Weave\'s own, which its picture has made');
  assert.deepEqual([(await rests({ whole: true })).sort(), again], [['canvas', 'canvas', 'light', 'light', 'light'], 5], 'and of the long one: the marks, and the three of the picture of one piece');
});

// (at the page's other address the system had what the Jets are opened with, and nothing of the prints that nobody had pressed there: by the time of the first the page took it to have the others, drew with them beside the Jets, and 2345's lost 57 pictures in three seconds
//  on the stand-in card. And on the next visit to the same address none of it was made ahead at all: Wed 30 Dec 2026)
test('beside a print that runs only those are drawn with that the page\'s own record has, whatever the card\'s pace says; and under a picture that stands those go all at once', async (t) => {
  const { firstOfPress, linkedForPress } = await import('../src/plan-pane.js'), { metBefore, theLinks } = await import('../src/card-programs.js'), { thePace } = await import('../src/first-draw.js');
  let isKept = true, isMet = false, again = 0;
  t.mock.method(theLinks, 'isBeside', () => true);
  t.mock.method(thePace, 'isKept', () => isKept);
  t.mock.method(metBefore, 'has', () => isMet);
  const { turns, next, chain } = onColdCard(t), taken = () => { next(); return turns.splice(0).flatMap(({ drew }) => drew).length; };
  chain.foresee({ kind: 'E', chart: 'plane' });
  chain.open();
  await isMade(chain);
  taken();
  const upTo = async (how) => { for (const until = Date.now() + 3000; chain.firstDraw(firstOfPress({ kind: 'E', chart: 'plane' }), { links: linkedForPress({ kind: 'E', chart: 'plane' }), ...how }) && Date.now() < until;) await new Promise((r) => setTimeout(r, 4)); return taken(); };
  assert.equal(await upTo({ isAside: true }), 0, 'by the pace alone: linked, and drawn with by nobody');
  isKept = false; isMet = true;
  assert.equal(await upTo({ isAside: true }), 5, 'by the record: all of the short list but the ground, which the picture has');
  chain.setVisible(true);
  assert.ok(await upTo({ paintAgain(under) { again++; under(); return true; } }) >= 0);
  assert.ok(again <= 1, `${again} pictures more`);
});
// (it was begun so with its bar: beside the Jets of 235, that nobody had touched, the page's progress said "Compiling sphere pattern shaders" for 35 to 55 ms on an M4, and the bar comes up after 60)
test('a ball\'s painter is begun beside a print that runs where the page\'s record has it, and nowhere else; and the page\'s bar says nothing of it, for nobody has asked', async (t) => {
  const { metBefore } = await import('../src/card-programs.js'), { shaderCompile } = await import('../src/shader-compile.js');
  let isMet = false;
  t.mock.method(metBefore, 'has', () => isMet);
  const { chain } = onColdCard(t), told = () => { const { active, quiet, jobs } = shaderCompile.getState(); return [active, quiet, jobs.map((j) => j.label)]; };
  chain.foresee({ kind: '', on: 'S' });
  chain.open();
  await isMade(chain);
  await shaderCompile.whenIdle();
  assert.deepEqual([chain.beginBall(), told()], [false, [false, false, []]], 'it is new to the card');
  isMet = true;
  assert.deepEqual([chain.beginBall(), told()], [true, [true, true, ['Compiling sphere pattern shaders']]]);
  assert.equal(chain.beginBall(), false, 'once');
  await shaderCompile.whenIdle();
});

// (Mon 28 Dec 2026: with the list open the marks' two programs and the shutter were linked by the press itself, and the canvas's painter had the picture for 0.15 s more)
test('where a press may be near the card links all that a print of the short list is drawn with, and draws with no more than one at rest is; beside a print that runs by itself one program to a step, and draws with none', async (t) => {
  const { firstOfPress, linkedForPress } = await import('../src/plan-pane.js'), { theLinks } = await import('../src/card-programs.js');
  t.mock.method(theLinks, 'mayBeAhead', () => true);
  const { links, turns, next, chain } = onColdCard(t, { onWanted() {} }), asked = [firstOfPress({ kind: 'H', chart: 'disc' }), { links: linkedForPress({ kind: 'H', chart: 'disc' }) }], most = [];
  chain.foresee({ kind: '', on: 'H', alone: true });
  chain.open();
  await isMade(chain);
  for (const until = Date.now() + 5000; chain.firstDraw(asked[0], { ...asked[1], isAside: true }) && Date.now() < until;) { const n = links.length; await new Promise((r) => setTimeout(r, 4)); most.push(links.length - n); }
  next();
  assert.deepEqual(links, ['ground', 'weave', 'kagome_poly', 'sheet_fill', 'sheet_line', 'cone', 'line', 'flow_disc_fast', 'copy', 'copy']);
  assert.deepEqual([Math.max(...most), turns.length], [1, 0], 'one to a step, and nothing is drawn with');
  for (const until = Date.now() + 5000; chain.firstDraw(...asked) && Date.now() < until;) await new Promise((r) => setTimeout(r, 4));
  next();
  assert.deepEqual([links.length, turns.flatMap(({ drew }) => drew).map(({ into }) => into)], [10, Array(5).fill('canvas')]);
});

// (a finger from 0.4 s on: the strands were up at 0.65 s, and what the folding painter needs held the card for four more steps of 55 to 195 ms under it)
test('what only the folding painter needs is not made under a hand that moves the picture, but when it lets go', async (t) => {
  let hand = true;
  const { gl, turns, next, chain } = onColdCard(t, { isUnderHand: () => hand }), light = () => { next(); return turns.flatMap(({ drew }) => drew).filter(({ into }) => into === String(gl.SRGB8_ALPHA8)).length; };
  chain.foresee({ ...QUOTIENT, folds: 'after' });
  chain.open();
  await isMade(chain);
  assert.ok(chain.isReady(), 'the painter of the strands is ready under the hand');
  const { turnsOf } = await import('../src/first-draw.js'), line = turnsOf(gl), before = light();
  for (let n = 0; n < 20; n++) line.busy();
  assert.deepEqual([light(), line.isHeld()], [before, true]);
  hand = false;
  while (line.busy());
  assert.deepEqual([light() - before, line.isHeld()], [3, false], 'its ground, its cones and its lines, into its atlas');
});

test('what is held under a hand holds no picture: one that a press brings waits for its own first draws and for no more', async (t) => {
  const { gl, chain } = onColdCard(t, { onWanted() {}, isUnderHand: () => true }), { turnsOf } = await import('../src/first-draw.js');
  chain.foresee({ kind: 'H', chart: 'disc', alone: true, cones: [{}] });                 // (the marks over another painter's print: they are not drawn on this canvas)
  chain.open();
  await isMade(chain);
  turnsOf(gl).add({ last: true, weight: 1, draw() {} });
  chain.foresee({ kind: 'H', chart: 'disc', cones: [{}] });
  assert.equal(chain.isReady(), false);
  for (let i = 0; i < 400 && !chain.isReady(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([chain.isReady(), turnsOf(gl).isHeld()], [true, true]);
});

// (Riemann's sphere, *632: ten first draws of 869 ms with programs that its picture is not drawn with, and the one that it is came after them)
test('in a chart of the whole flat plane the folding painter has the picture first: what it draws with is made at once, under a hand too, and the strands\' own for the canvas while the page rests', async (t) => {
  const { gl, turns, next, chain } = onColdCard(t, { isUnderHand: () => true });
  chain.foresee({ kind: 'E', chart: 'riemann', cones: [{}], lines: [{ open: true }], folds: 'first' });
  chain.open();
  await isMade(chain);
  next();
  assert.ok(chain.isReady());
  assert.deepEqual(turns.flatMap(({ drew }) => drew).map(({ into }) => into), Array(5).fill(String(gl.SRGB8_ALPHA8)), 'its ground, cones and open lines in the atlas, and the two copies');
  assert.deepEqual([chain.willFold('E'), chain.willFold('H')], ['first', '']);
});

test('and where a press brings that chart it waits for the folding painter\'s atlas alone: what the picture moves by comes after it, and until then it moves sharp', async (t) => {
  const { shaderCompile } = await import('../src/shader-compile.js'), { gl, turns, next, chain } = onColdCard(t, { onWanted() {} }), flat = { kind: 'E', chart: 'plane', cones: [{}], lines: [{ open: true }] };
  chain.foresee(flat);
  chain.open();
  await isMade(chain);
  chain.setVisible(true);
  next(); turns.length = 0;
  chain.foresee({ ...flat, chart: 'riemann', folds: 'first' });
  assert.equal(chain.isReady(), false);
  for (let i = 0; i < 400 && !chain.isReady(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
  next();
  assert.deepEqual([chain.isReady(), turns.flatMap(({ drew }) => drew).map(({ into }) => into)], [true, Array(3).fill(String(gl.SRGB8_ALPHA8))], 'its ground, cones and open lines');
});

// (Mon 28 Dec 2026: Unfold set out without it, and it fell into the way)
test('what follows on a picture that stands is told of until it is made: the program of its flick, and the first draw with that onto the canvas, which goes under one picture more', async (t) => {
  let asked = 0;
  const { shaderCompile } = await import('../src/shader-compile.js'), { chain } = onColdCard(t, { onWanted() {}, onReady: () => { asked++; } });
  chain.foresee(BY_TILE);
  chain.open();
  await isMade(chain);
  chain.setVisible(true);
  chain.prepare2DTargets(900, 700, 900, 700, 1);
  assert.deepEqual([chain.isComing(), chain.isFollowed()], [false, false], 'its picture is up, and nobody has asked for more');
  asked = 0;
  chain.prepareShutter('H', 'disc');
  assert.deepEqual([chain.isComing(), chain.isFollowed()], [false, true]);
  for (let i = 0; i < 400 && chain.isFollowed(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
  assert.deepEqual([chain.isFollowed(), asked], [false, 1], 'the page is asked for the picture that its first draw goes under');
});

test('a context that is lost in the middle of them has no more, and all of them again when it is given back', async (t) => {
  const { turns, next, listeners, chain } = onColdCard(t);
  chain.foresee?.(QUOTIENT);
  chain.open();
  for (let n = 0; n < 200 && turns.length < 3; n++) await new Promise((r) => setTimeout(r, 1));
  listeners.webglcontextlost({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 40));
  next();
  assert.ok(turns.length <= 4 && !chain.isInitialized(), `${turns.length} until then`);
  turns.length = 0;
  assert.equal(chain.hasFirstDraws(), false, 'while it is away there are none to make');
  listeners.webglcontextrestored();
  await isMade(chain);
  assert.ok(chain.isInitialized());
  assert.equal(chain.hasFirstDraws(), true, 'and those for a page that rests are to be made again too (page-copies.js, lookAhead)');
  for (const until = performance.now() + 9000; chain.firstDraw() && performance.now() < until;) await new Promise((r) => setTimeout(r, 4));
  assert.equal(chain.hasFirstDraws(), false, 'until all of them are made');
});

test('a card that refuses one of them has no painter, whether that is found with the first picture or while the page rests: the canvas\'s own has every picture, and nobody waits for more', async (t) => {
  for (const [name, isFirst] of [['line', true], ['cusp_fill', false]]) {
    await t.test(name, async (t) => {
      const { gl, links, chain } = onColdCard(t, { onWanted() {} }), refused = new Set(), link = gl.linkProgram, ask = gl.getProgramParameter;
      gl.linkProgram = (program) => { link(program); if (links.at(-1) === name) refused.add(program); };
      gl.getProgramParameter = (program, what) => (what === gl.LINK_STATUS && refused.has(program) ? false : ask.call(gl, program, what));
      chain.foresee(QUOTIENT);
      chain.open();
      await isMade(chain);
      assert.deepEqual([chain.isReady(), chain.isComing(), refused.size], isFirst ? [false, false, 1] : [true, false, 0], 'with the first picture');
      if (isFirst) return;
      for (const until = performance.now() + 60000; !refused.size && chain.firstDraw() && performance.now() < until;) await new Promise((r) => setTimeout(r, 2));
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual([refused.size, chain.isReady(), chain.isComing()], [1, false, false], 'while the page rests');
    });
  }
});

// (Mon 28 Dec 2026. 3333's Quotient, as a visit opens on it, is drawn with seven programs and stood behind all nineteen, 300,000 signs of text; the Jets and a ball, which are drawn with none, behind the same: QUEUE.md, item 50)
test('the card makes what the picture at hand is drawn with, and that picture waits for no more; the others while the page rests, one at a time, first those that a hand is likely to ask for', async (t) => {
  const drawnWith = async (told) => { const it = onColdCard(t, { onWanted() {} }); it.chain.foresee(told); it.chain.open(); await isMade(it.chain); assert.ok(it.chain.isReady(), JSON.stringify(told)); return it; };
  const { gl, links, turns, next, chain } = await drawnWith(BY_TILE), shutterOf = { disc: 'flow_disc_fast', uhp: 'flow_chart', klein: 'flow_chart', plane: 'flow_plane_fast' };
  assert.deepEqual(links.slice().sort(), ['cone', 'copy', 'copy', 'flow_disc_fast', 'ground', 'sheet_fill', 'sheet_line']);
  for (const [kind, chart] of [['H', 'disc'], ['H', 'uhp'], ['H', 'klein'], ['E', 'plane']]) {
    assert.deepEqual((await drawnWith({ ...WEAVE, kind, chart })).links.sort(), ['copy', 'copy', shutterOf[chart], 'ground', 'kagome_poly', 'weave'], `the Weave on ${kind} ${chart}`);
  }
  for (const nothing of [{ kind: '', on: 'S' }, { kind: '', on: 'H', alone: true }]) assert.deepEqual((await drawnWith(nothing)).links, [], 'a ball, and the Jets with no mark over them');

  chain.setVisible(true);
  next(); turns.length = 0;
  const had = links.length, most = [];
  let first = null;                                                                    // (what was linked by the time that the other charts' shutter was drawn with)
  for (const until = performance.now() + 60000; chain.firstDraw() && performance.now() < until;) {
    const n = links.length;
    await new Promise((r) => setTimeout(r, 2));
    most.push(links.length - n);
    next();
    if (!first && turns.some(({ drew }) => drew.some(({ into }) => into === String(gl.SRGB8_ALPHA8)))) first = links.slice(had);
  }
  assert.ok(Math.max(...most) <= 1, 'one between two turns');
  assert.deepEqual(first, ['weave', 'kagome_poly', 'line', 'flow_chart', 'ribbon', 'kagome_poly'], 'what a list of prints or of charts can bring (the figures\' fragments are the Kagome\'s); a cusp\'s and a funnel\'s come behind what those are drawn with');
  assert.deepEqual(links.slice(had, had + 4), ['weave', 'kagome_poly', 'line', 'flow_chart'], 'another print of the short list, the marks, and what another chart goes through');
  assert.deepEqual([links.length, chain.firstDraw()], [20, false], 'and in the end all of them are there');
});

// (Mon 28 Dec 2026: by need alone the Weave, 0.9 s after the first picture of 3333's Quotient, had the canvas's painter for 0.4 s, until its programs were linked)
test('on a card that links beside its line what a quick press may bring is linked as soon as the first picture stands, each by itself, and drawn with by nobody; not beside the Jets, and not on one that links in its line', async (t) => {
  const { theLinks } = await import('../src/card-programs.js'), { shaderCompile } = await import('../src/shader-compile.js'), more = ['flow_chart', 'kagome_poly', 'kagome_poly', 'line', 'ribbon', 'weave'];     // (the figures' program has the Kagome's fragments: the second of that name)
  let isBeside = true;
  t.mock.method(theLinks, 'isBeside', () => isBeside);
  for (const [told, beside, after] of [[BY_TILE, true, more], [BY_TILE, false, []], [{ kind: '', on: 'H', alone: true }, true, []]]) {
    isBeside = beside;
    const { links, turns, next, chain } = onColdCard(t, { onWanted() {} });
    chain.foresee(told);
    chain.open();
    await isMade(chain);
    next();
    const had = told.kind ? 7 : 0, drew = turns.length;
    assert.ok(chain.isReady());
    for (let i = 0; i < 12; i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
    next();
    assert.deepEqual([links.slice(had).sort(), turns.length], [after, drew], `${JSON.stringify(told.kind)}, ${beside ? 'beside' : 'in'} its line`);
    if (!after.length) continue;
    chain.foresee(WEAVE);
    assert.deepEqual([links.length, chain.isReady()], [had + after.length, false], 'and the Weave, pressed, has its first draws to come and no more');
  }
});

// (The rule of Wed 23 Dec 2026, held by the browser's section "no picture makes what it is drawn with": of its thirteen first uses 2222's Clocks, taken to the map of the whole plane under Play, linked a program inside a picture on Mon 28 Dec, before that went live)
test('a picture that lacks a program begins none itself: they are given to the card in a turn of their own after it, all that the last picture told of', async (t) => {
  const { gl, links, chain } = onColdCard(t, { onWanted() {} }), { getExtension, getProgramParameter } = gl;
  // (a card that says when a program is linked, as all of his do, is given a batch in the turn that it is begun in)
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : getExtension?.call(gl, name) ?? null);
  gl.getProgramParameter = (program, what) => (what === 0x91B1 ? true : getProgramParameter.call(gl, program, what));
  chain.foresee(BY_TILE);
  chain.open();
  await isMade(chain);
  const had = links.length;
  for (const told of [WEAVE, { kind: 'E', chart: 'riemann', cones: [{}], lines: [{ open: true }], folds: 'first' }, WEAVE]) {
    chain.foresee(told);
    assert.deepEqual([links.length, chain.isReady()], [had, false], 'in the picture\'s own turn');
  }
  for (let i = 0; i < 400 && !chain.isReady(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([links.slice(had).sort(), chain.isReady()], [['kagome_poly', 'weave'], true], 'after it, and what no picture tells of any more is left');
});

// (what a press brought within a second of the last one, or under Play, had its programs and their first draws inside its picture: 0.6 s for the Weave with Riemann's sphere)
test('a print that a press brings waits for what it is drawn with at rest, and the canvas\'s own painter has it until then; it moves sharp until what it needs as it moves is there, and the one before it is there at once', async (t) => {
  let asked = 0;
  const { shaderCompile } = await import('../src/shader-compile.js'), { links, chain } = onColdCard(t, { onWanted() {}, onReady: () => { asked++; } });
  const there = async (is) => { for (let i = 0; i < 400 && !is(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); } return is(); };
  chain.foresee(BY_TILE);
  chain.open();
  await isMade(chain);
  chain.setVisible(true);
  assert.deepEqual([chain.isReady(), chain.isComing(), chain.canShut(false)], [true, false, true]);
  links.length = asked = 0;
  chain.foresee(WEAVE);
  assert.deepEqual([chain.isReady(), chain.isComing()], [false, true], 'pressed');
  assert.ok(await there(() => chain.isReady()));
  assert.deepEqual([links.slice().sort(), asked, chain.canShut(false)], [['kagome_poly', 'weave'], 1, false], 'the page is asked for its picture once more, and that one does not go through the shutter yet');
  chain.prepareShutter('H', 'disc');
  assert.ok(await there(() => chain.canShut(false)), 'made between its pictures');
  chain.foresee(BY_TILE);
  assert.deepEqual([chain.isReady(), links.length], [true, 2]);
  chain.foresee({ ...BY_TILE, chart: 'klein' });
  assert.deepEqual([chain.isReady(), chain.canShut(false)], [true, false], 'another chart is drawn with the same at rest: it has a shutter of its own');
});

// (Mon 28 Dec 2026, on a card that had not met them. The first rest of a picture asked for its shutter, and nobody else did: under Play there is no rest, and Klein's chart and the Weave, pressed there, went on sharp for as long as it played, 0 of 360
// pictures in six seconds through the shutter where all had been from the third of a second on; and what a finger took at once was sharp for the whole of that drag)
test('a picture that moves and lacks its shutter asks for it and has it between the pictures that follow, though the page does not rest: under Play, under a hand, and where the painter that folds has it', async (t) => {
  const VORONOI = { kind: 'H', chart: 'klein', cones: [{}], collar: [[{ strands: 2 }]], folds: 'after' };
  for (const [name, hand, told, folded] of [
    ['a chart, under Play', false, { ...BY_TILE, chart: 'klein' }], ['and under a hand', true, { ...BY_TILE, chart: 'klein' }], ['a print, under Play', false, WEAVE], ['and under a hand', true, WEAVE],
    ['a print that is folded, under Play', false, VORONOI, true], ['and under a hand', true, VORONOI, true],
  ]) {
    await t.test(`${told.chart}: ${name}`, async (t) => {
      let isUnderHand = false;
      const { gl, turns, next, chain } = onColdCard(t, { onWanted() {}, isUnderHand: () => isUnderHand }), wait = () => new Promise((r) => setTimeout(r, 5)), paint = () => {
        assert.ok(chain.render({
          W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'H', chart: told.chart, ground: '#000000', edge: '#333944', ink: '#dddddd', ribbon: 0.075, collar: [], byF: [], rims: [],
          colors: ['#335588', '#cc6622'], selC: new Set(), selK: new Set(), n: 2, orders: [2, 3], cones: [], lines: [], sceneR: 4, drsTier: 0, motion: { kind: 'H', X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: true, taps: 12 },
        }));
        return chain.blurInfo().blurActive;
      }, isShut = () => (folded ? chain.canShut(false) : paint());
      chain.foresee(BY_TILE);
      chain.open();
      await isMade(chain);
      chain.setVisible(true);
      isUnderHand = hand;
      chain.foresee(told);
      for (let i = 0; i < 400 && !chain.isReady(); i++) await wait();
      next(); turns.length = 0;
      assert.equal(isShut(), false, 'as it is pressed it is drawn sharp, and holds nothing');
      let n = 1;
      while (n < 400 && !isShut()) { n++; await wait(); }
      assert.ok(n < 400, 'and a few pictures later it goes through the shutter');
      next();
      const drew = turns.flatMap(({ drew }) => drew).map(({ into }) => into).filter((into) => into !== 'canvas'), isLight = (into) => into === String(gl.SRGB8_ALPHA8);
      // (the shutter of its chart; the Weave's two as they are painted in a picture that moves; and the bands of a print that is folded, for that painter's picture of one piece, which waits for the hand)
      assert.deepEqual([drew.filter(isLight).length, drew.filter((into) => !isLight(into)).length], told === WEAVE ? [0, 2] : [folded && !hand ? 2 : 1, 0], 'for what that one needs, and no more');
    });
  }
});

// (Mon 28 Dec 2026: Klein's chart 0.4 s after the first picture of 3333's Quotient had the canvas's painter for 0.8 to 1.5 s, until the shutter of that chart was there too)
test('a chart or a print that is chosen before the first picture stood waits for what it is drawn with at rest, and what it lacks is begun at once, beside what is on its way', async (t) => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  for (const [name, next, lacks] of [['another chart', { ...BY_TILE, chart: 'klein' }, []], ['another print', WEAVE, ['weave', 'kagome_poly']]]) {
    const { links, chain } = onColdCard(t, { onWanted() {} });
    chain.foresee(BY_TILE);
    chain.open();
    await new Promise((r) => setTimeout(r, 1));
    chain.foresee(next);
    assert.equal(chain.isReady(), false, name);
    for (let i = 0; i < 400 && !chain.isReady(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
    assert.deepEqual([chain.isReady(), links.slice(7).sort()], [true, lacks.slice().sort()], `${name}: with the seven of the picture that it opened with`);
    assert.equal(chain.canShut(false), false, `${name} moves sharp until what it needs for that is there`);
  }
});

test('a picture that comes to draw with a program of which nobody had told comes to nothing: the canvas has the pane, the program is made, and the next picture is whole', async (t) => {
  let asked = 0;
  const { gl, links, chain } = onColdCard(t, { onWanted() {}, onReady: () => { asked++; } }), paint = (cones) => chain.render({
    W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'H', chart: 'disc', ground: '#000000', edge: '#333944', ink: '#dddddd', ribbon: 0.075, collar: [], byF: [], rims: [],
    colors: ['#335588', '#cc6622'], selC: new Set(), selK: new Set(), n: 2, orders: [2, 3], cones, lines: [], sceneR: 4, motion: null, drsTier: 0,
  });
  chain.foresee({ kind: 'H', chart: 'disc' });
  chain.open();
  await isMade(chain);
  assert.deepEqual([paint([]), links.includes('cone')], [true, false]);
  asked = 0;
  let bound = 0;
  gl.bindVertexArray = (vao) => { bound = vao; };
  assert.deepEqual([paint([{ f: 0, p: [0, 0, 1] }]), chain.isReady(), chain.isComing(), bound], [false, false, true, null], 'and nothing of the picture is left bound');
  const { shaderCompile } = await import('../src/shader-compile.js');
  for (let i = 0; i < 400 && !chain.isReady(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
  assert.deepEqual([paint([{ f: 0, p: [0, 0, 1] }]), links.filter((name) => name === 'cone').length, asked], [true, 1, 1]);
});

test('where the pictures leave no turn between them the pane opens its context in a turn of its own', async (t) => {
  const { loop } = await import('../src/loop.js'), { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas } = makeChainMock(), gl = canvas.getContext('webgl2');
  let opened = 0;
  canvas.getContext = (kind) => { if (kind === 'webgl2') opened++; return gl; };
  overlayCanvas.getContext = () => ({});
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const page = swapGlobals({ document: { createElement: () => canvas }, HTMLCanvasElement: class {}, WebGL2RenderingContext: class {}, window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: true }) } });
  t.after(page.restore);
  Object.setPrototypeOf(overlayCanvas, HTMLCanvasElement.prototype);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(loop, 'later', () => {});                                             // (the queue between pictures: it comes to nothing)
  const chain = createDisc(overlayCanvas, { asyncCompile: true }).getChainGL();
  assert.deepEqual([chain.getGL(), opened], [null, 0]);
  t.mock.timers.tick(200);
  assert.deepEqual([chain.getGL() === gl, opened], [true, 1], 'and does not stay with the canvas\'s slower picture, which is what left the queue no turn');
});

test('moving fluid generators reach the shutter without a canvas upload and empty passes clear the target', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { pick } = await import('../tools/lib/devices.mjs');
  const { viewport, dpr } = pick('ipad-safari')[0];
  const { canvas, overlayCanvas } = makeChainMock();
  const gl = canvas.getContext('webgl2');
  const upload = t.mock.method(gl, 'texSubImage2D');
  const draw = t.mock.method(gl, 'drawArraysInstanced');
  const clear = t.mock.method(gl, 'clearColor');
  const overlay = { setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, stroke() {}, save() {}, restore() {}, clip() {}, rect() {}, moveTo() {}, lineTo() {} };
  overlayCanvas.getContext = () => overlay;
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, ...viewport });
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: dpr, addEventListener() {}, matchMedia: () => ({ matches: true }) },
  });
  t.after(page.restore);
  const disc = createDisc(overlayCanvas);
  // (the radial views since Tue 22 Dec 2026: their marks rode sharp over the blurred ink until then)
  for (const chart of ['disc', 'klein', 'uhp', 'band', ...RADIAL_CHARTS, 'plane']) {
    const flat = chart === 'plane', kind = flat ? 'E' : 'H';
    if (flat) disc.setEuclidSubtype('wallpaper');
    disc.setChart(chart);
    const cone = { f: 0, p: flat ? [0, 0] : [0, 0, 1] };
    const line = flat ? { mirror: true, p: [0, 0], t: [1, 0] } : { mirror: true, n: [1, 0, 0] };
    for (const [cones, lines] of [[[cone], [line]], [[], []], [[cone], []], [[], [line]]]) {
      const actual = [];
      draw.mock.resetCalls();
      clear.mock.resetCalls();
      disc.draw({
        kind, chart, fluid: true, marks: true, print: 'jets', exposeGenerators: true,
        scene: { cones, lines }, colors: ['#345'], names: [null], collar: [], orders: [2],
        onGeneratorDraw: (drawn, exposed) => actual.push([drawn, exposed]),
        motion: { kind, X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true },
      });
      assert.equal(disc.renderPath(), '2d-blur', chart);
      assert.equal(upload.mock.callCount(), 0, chart);
      assert.ok(clear.mock.calls.some(c => c.arguments.join() === '0,0,0,0'), chart);
      assert.equal(draw.mock.callCount(), cones.length + lines.length, chart);
      assert.deepEqual(actual, [[!!(cones.length + lines.length), true]], chart);
    }
  }
});

// His note of Tue 22 Dec 2026, 12:59, at o2 in the log-radial disc: "I'm seeing pops happening when I scroll, so I think it
// switches between the regular view and the approximate view, and there's something about approximation that changes the
// intensity." The still picture is painted on the screen, which mixes what is half transparent by its stored values; a moving
// one was painted into a texture that mixes it as light, so that whatever fades into the black ground was lighter as long as
// the picture moved (the rim of his view by 9 of L*). It is painted by the same numbers now, in a target that keeps them as the
// screen does, and turned into light as a whole.
test('n-1222-125955: a moving picture is painted as the still one is, thing for thing and number for number, and only then turned into light for its exposure', (t) => {
  const { canvas, overlayCanvas } = makeChainMock();
  const gl = canvas.getContext('webgl2'), W = 900, H = 700;
  const page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) } });
  t.after(page.restore);
  // (what each texture keeps, which one a framebuffer paints into, and each draw with the numbers it was given)
  const format = new Map(), paints = new Map(); let tex = null, fbo = null, log = [], given = [];
  const hear = (name, see) => { const was = gl[name]; gl[name] = (...a) => { see(...a); return was.apply(gl, a); }; };
  hear('bindTexture', (_, x) => { tex = x; }); hear('texImage2D', (_, level, inner) => { if (!level && tex) format.set(tex, inner); });
  hear('bindFramebuffer', (_, f) => { fbo = f; }); hear('framebufferTexture2D', (_, at, kind, x) => { paints.set(fbo, x); });
  for (const name of ['uniform1f', 'uniform2f', 'uniform3f', 'uniform4f']) hear(name, (at, ...v) => { if (!at || at.name !== 'uOpaqueRim') given.push([at && at.name, ...v.map((x) => +Number(x).toFixed(6))]); });   // (uOpaqueRim: the rim of a moving picture is cut by its exposure)
  hear('bufferSubData', (_, from, data) => { given.push(['data', from, ...Array.from(data.subarray ? data.subarray(0, 400) : [], (x) => +x.toFixed(5))]); });
  gl.blitFramebuffer ??= () => {};                             // (what a smaller picture would be copied up by)
  const into = () => (fbo ? (format.get(paints.get(fbo)) === gl.SRGB8_ALPHA8 ? 'light' : 'as shown') : 'the screen');
  for (const name of ['drawArrays', 'drawArraysInstanced']) hear(name, () => { log.push({ into: into(), given }); given = []; });
  const chain = createChainGL(overlayCanvas), row = (x, y, z) => [x, y, z];
  assert.ok(chain && chain.isReady());
  for (const chart of ['disc', 'klein', 'uhp', 'band', ...RADIAL_CHARTS, 'plane']) for (const dark of [true, false]) {
    const flat = chart === 'plane', kind = flat ? 'E' : 'H', at = (x, y) => (flat ? row(x, y, 1) : row(x, y, Math.hypot(x, y, 1)));
    const lines = flat ? [{ mirror: true, p: [0, 0], t: [1, 0] }] : [{ mirror: true, n: [1, 0, 0] }, { mirror: true, n: [0.2, 1, 0.1] }];
    const drawn = (motion, drsTier = 0) => {
      log = []; given = [];
      assert.ok(chain.render({
        W, H, dpr: 2, cx: W / 2, cy: H / 2, Rpx: 330, scaleE: 100, kind, chart, dark, ground: dark ? '#000000' : '#fbf8f1', edge: '#333944', ink: '#dddddd', mirrorInk: '#99aabb', ribbon: 0.075, collar: [], byF: [], rims: [],
        colors: ['#335588', '#cc6622'], selC: new Set(), selK: new Set(), n: 2, orders: [2, 3], cones: [at(0, 0), at(0.4, 0.1), at(-0.3, 0.5)].map((p, i) => ({ f: i % 2, p })), lines, sceneR: 4, motion, drsTier,
      }));
      return log;
    };
    const motion = { kind, X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60 };
    drawn(null); drawn(motion);                                // (the first of each makes what is made once)
    const still = drawn(null);
    // (the still one is itself at every tier: until Thu 24 Dec 2026 a finger that had gone fast and stood had it in a lower one's larger pixels,
    // darker and thinner, until it was lifted)
    for (const tier of [1, 2]) assert.deepEqual(drawn(null, tier), still, `${chart}, ${dark ? 'dark' : 'light'}, tier ${tier}: a picture with no blur is the one at rest`);
    // (at every tier of the quality: in the larger pixels of a lower one it was darker, and a step of the quality a step of the light)
    for (const tier of [0, 1, 2]) {
      const what = `${chart}, ${dark ? 'dark' : 'light'}, tier ${tier}`, moving = drawn(motion, tier), laid = moving.findIndex((d) => d.into === 'light');
      assert.ok(still.length >= 3 && still.every((d) => d.into === 'the screen'), `${what}: the still picture is painted on the screen`);
      assert.equal(laid, still.length, `${what}: as many things are painted in motion before the picture is laid as light`);
      assert.ok(moving.slice(0, laid).every((d) => d.into === 'as shown'), `${what}: and into a target that keeps them as the screen does`);
      assert.deepEqual(moving.slice(0, laid).map((d) => d.given), still.map((d) => d.given), `${what}: by the same numbers`);
      const step = moving[laid].given.find(([name]) => name === 'uStep');
      assert.ok(tier ? step && step[1] > 1 && step[1] <= 2 && Math.abs(step[1] - step[2]) < 0.01 : !step, `${what}: its light is drawn together into the pixels of the tier (${step})`);
      assert.equal(moving.at(-1).into, 'the screen', `${what}: and its exposure on the screen`);
    }
  }
});

test('flat Clocks keep drawing the moving mesh without clearing the empty overlay on every pan', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas } = makeChainMock();
  const clearRect = t.mock.fn();
  overlayCanvas.getContext = () => ({ setTransform() {}, clearRect });
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
  });
  t.after(page.restore);
  const disc = createDisc(overlayCanvas);
  const underMesh = t.mock.fn(() => true);
  const pan = (sub = 'wallpaper') => {
    disc.setEuclidSubtype(sub);
    disc.setChart('plane');
    disc.draw({
      kind: 'E', chart: 'plane', euclidSubtype: sub, fluid: true, marks: false,
      scene: { cones: [], lines: [] }, colors: [], collar: [], underPaint() {}, underMesh,
      motion: { kind: 'E', X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true },
    });
    assert.equal(disc.renderPath(), '2d-blur');
  };
  pan();
  pan();
  assert.equal(clearRect.mock.callCount(), 1);
  disc.setChart('proj');
  pan();
  assert.equal(clearRect.mock.callCount(), 2);
  pan('frieze');
  pan('frieze');
  assert.equal(clearRect.mock.callCount(), 3);
  assert.equal(underMesh.mock.callCount(), 5);
});

// (his ask of Wed 23 Dec 2026, 22:53, "common causes of hitches and pops": the pane painted the picture for a shutter that then stayed shut, and
// showed what it had painted: 1.1 pixels to the CSS pixel on a wide pane, stretched. A slow hand went over that length and back with every step)
test('a print under the pane is painted for the shutter only where the shutter opens on it: a picture without a blur is the one of rest', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas } = makeChainMock();
  const drawImage = t.mock.fn(), underPaint = t.mock.fn();
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, rect() {}, clip() {}, fill() {}, stroke() {}, fillRect() {},
    moveTo() {}, lineTo() {}, arc() {}, setLineDash() {}, measureText: () => ({ width: 14 }), fillText() {}, drawImage,
  };
  overlayCanvas.getContext = () => ctx;
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const getGL = canvas.getContext;
  canvas.getContext = (kind) => (kind === '2d' ? { ...ctx, drawImage() {} } : getGL(kind));
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} },
  });
  t.after(page.restore);
  const disc = createDisc(overlayCanvas), deep = { chartId: 0, mode: 1, nx: 0, ny: 1, h0Px: 500, kap: 1e-4, logZ: Math.log(20), vRefPx: 400, logScalePx: 6, scalePx: 400 };
  const steps = Array.from({ length: 61 }, (_, i) => 0.05 * i);                  // (how far the picture goes in this frame, CSS px)
  for (const [chart, camera] of [['disc'], ['klein'], ['uhp'], ['band'], ['log'], ['disc', deep], ['plane'], ['ring']]) {
    const flat = chart === 'plane' || chart === 'ring', ways = new Set(), kind = flat ? 'E' : 'H';
    disc.kind = kind;
    if (flat) disc.setEuclidSubtype(chart === 'ring' ? 'frieze' : 'wallpaper');
    disc.setChart(chart);
    disc.setDeep(camera || null);
    const scale = chart === 'ring' ? 2 * Math.hypot(450, 350) : flat ? disc.scaleE : disc.Rpx();   // (a ring turns about the middle: its way is a corner's)
    for (const px of steps) {
      underPaint.mock.resetCalls(); drawImage.mock.resetCalls();
      const v = 60 * px / scale;
      disc.draw({
        kind, chart, ...(flat ? { euclidSubtype: chart === 'ring' ? 'frieze' : 'wallpaper' } : null), fluid: true, marks: false, print: 'clocks',
        scene: { cones: [], lines: [], segs: [], glides: [], rims: [] }, colors: [], collar: [], underPaint,
        motion: { kind, X: chart === 'ring' ? { k: v, br: 0, bi: 0 } : { k: 0, br: v, bi: 0 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 },
      });
      const way = [disc.renderPath(), underPaint.mock.callCount(), drawImage.mock.callCount()].join(' ');
      assert.ok(way === '2d 0 0' || way === '2d-blur 1 0', `${chart}${camera ? ', past 16 times' : ''}, a step of ${px.toFixed(2)} px: ${way} (the path, how often the print was painted, and how often a canvas was laid on the pane's)`);
      ways.add(way);
    }
    assert.equal(ways.size, camera ? 1 : 2, `${chart}: ${[...ways].join(', ')}`);
  }
});

test('unmarked H Clocks paint moving names above both the native mesh and its canvas fallback', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { tx } = await import('../src/hyp.js');
  const { canvas, overlayCanvas } = makeChainMock();
  const fillText = t.mock.fn(), underPaint = t.mock.fn();
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, roundRect() {}, moveTo() {}, lineTo() {}, drawImage() {},
    measureText: () => ({ width: 14 }), fillText,
  };
  overlayCanvas.getContext = () => ctx;
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const getGL = canvas.getContext;
  canvas.getContext = (kind) => kind === '2d' ? { ...ctx, fillText: () => assert.fail('name blurred into mesh') } : getGL(kind);
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class {},
  });
  t.after(page.restore);
  const disc = createDisc(overlayCanvas);
  const opts = {
    kind: 'H', chart: 'uhp', fluid: true, marks: false, print: 'clocks',
    colors: ['#345'], names: ['P₂'], collar: [], underPaint,
    motion: { kind: 'H', X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, keepTent: true },
  };
  const mesh = t.mock.fn(() => true);
  disc.draw({ ...opts, underMesh: mesh, scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [] }, rest: true });
  disc.carry(tx(0.1));
  assert.ok(disc.canCarryNames());
  const pan = { ...opts, scene: { cones: [], lines: [] }, rest: false, carryNames: true };
  disc.draw({ ...pan, underMesh: mesh });
  assert.equal(mesh.mock.callCount(), 2);
  assert.equal(underPaint.mock.callCount(), 0);
  assert.equal(disc.renderPath(), '2d-blur');
  const failed = t.mock.fn(() => false);
  disc.draw({ ...pan, underMesh: failed });
  assert.equal(failed.mock.callCount(), 1);
  assert.equal(underPaint.mock.callCount(), 1);
  assert.equal(disc.renderPath(), '2d-blur');
  const labels = fillText.mock.calls.map((call) => call.arguments);
  assert.deepEqual(labels.map(([name]) => name), ['P₂', 'P₂', 'P₂']);
  assert.ok(labels[1][1] > labels[0][1]);
  assert.deepEqual(labels[2], labels[1]);
});

test('cullHypBall frustum-culls off-screen Disc and Klein tiles at high zoom while preserving every visible tile', () => {
  const mkEntry = (maxR) => ({
    maxR,
    maxScaleMul: Math.exp(maxR),
    coshMaxR: Math.cosh(maxR),
    sinhMaxR: Math.sinh(maxR),
    expNegMaxR: Math.exp(-maxR),
  });
  const boostMat = (d, th) => {
    const c = Math.cos(th), s = Math.sin(th);
    const ch = Math.cosh(d), sh = Math.sinh(d);
    const m = ch - 1;
    return [
      1 + m * c * c, m * c * s, sh * c,
      m * c * s, 1 + m * s * s, sh * s,
      sh * c, sh * s, ch,
    ];
  };
  const W = 443, H = 771;
  const entry = mkEntry(0.6);
  const farT = boostMat(3.0, 0.7);
  const centerT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const chart of ['disc', 'klein', 'uhp']) {
    const G = chartGeom(chart, W, H, 0, 32);
    const frame = { G, W, H, isDisc: chart === 'disc', isUhp: chart === 'uhp', isKlein: chart === 'klein', isEuclid: false, useCull: true };
    assert.ok(cullHypBall(frame, entry, centerT, 1.04, 24) > 0, `${chart}: origin tile kept at z=32`);
    assert.equal(cullHypBall(frame, entry, farT, 1.04, 24), -1, `${chart}: far off-screen tile culled at z=32`);
  }

  // Soundness sweep: any point q in B_H(p0, maxR) projecting inside [0, W] x [0, H] must not be culled.
  const out = [0, 0, 0];
  let seed = 1337;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (const chart of ['disc', 'klein', 'uhp']) {
    const G = chartGeom(chart, W, H, 0.3, 16);
    const frame = { G, W, H, isDisc: chart === 'disc', isUhp: chart === 'uhp', isKlein: chart === 'klein', isEuclid: false, useCull: true };
    for (let i = 0; i < 80; i++) {
      const d = rng() * 4.0, th = rng() * Math.PI * 2, maxR = 0.2 + rng() * 1.2;
      const e = mkEntry(maxR), T = boostMat(d, th);
      const culled = cullHypBall(frame, e, T, 1.04, 12) < 0;
      if (!culled) continue;
      for (let j = 0; j < 12; j++) {
        const rr = rng() * maxR, phi = rng() * Math.PI * 2;
        const lx = Math.sinh(rr) * Math.cos(phi), ly = Math.sinh(rr) * Math.sin(phi), lz = Math.cosh(rr);
        const q = [
          T[0] * lx + T[1] * ly + T[2] * lz,
          T[3] * lx + T[4] * ly + T[5] * lz,
          T[6] * lx + T[7] * ly + T[8] * lz,
        ];
        projectInto(G, q, out);
        const inView = out[0] >= 0 && out[0] <= W && out[1] >= 0 && out[1] <= H;
        const bigEnough = out[2] > 1.5;
        assert.ok(!(inView && bigEnough), `${chart}: visible point [${out.map((v) => v.toFixed(1))}] culled at d=${d.toFixed(2)}, maxR=${maxR.toFixed(2)}`);
      }
    }
  }
});

test('discMaxTravelPx matches full-disc travel at z=1 and clips off-screen rotation inflation at z=32', () => {
  const G1 = chartGeom('disc', 900, 864, 0, 1);
  const X = { k: 0.4, br: 0.1, bi: -0.05 };
  const tFull = discMaxTravelPx(G1, 900, 864, X, 1 / 30);
  const tRef = psuMaxTravel(X, 1 / 30) * G1.Rpx;
  assert.ok(Math.abs(tFull - tRef) <= 1e-6 * tRef + 0.5, `z=1 disc travel matches (${tFull.toFixed(2)} vs ${tRef.toFixed(2)})`);

  for (const chart of ['disc', 'klein']) {
    const G32 = chartGeom(chart, 443, 771, 0, 32);
    const Xrot = { k: 0.8, br: 0, bi: 0 };
    const offscreenRef = psuMaxTravel(Xrot, 1 / 30) * G32.Rpx;
    const clipped = discMaxTravelPx(G32, 443, 771, Xrot, 1 / 30);
    assert.ok(offscreenRef > 250, `expected off-screen probe > 250 px, got ${offscreenRef.toFixed(1)}`);
    assert.ok(clipped < 40, `${chart} z=32 visible travel stayed bounded (${clipped.toFixed(1)} px vs ${offscreenRef.toFixed(1)} px)`);
  }
});

test('createDisc withZoomStep maintains zoom shutter continuity across slow frames up to 180 ms', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas } = makeChainMock();
  const rect = () => ({ left: 0, top: 0, width: 443, height: 771 });
  canvas.getBoundingClientRect = rect;
  overlayCanvas.getBoundingClientRect = rect;
  overlayCanvas.getContext = () => ({
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    arc() {}, fillRect() {}, setLineDash() {}, quadraticCurveTo() {}, closePath() {},
    roundRect() {}, measureText: () => ({ width: 14 }), fillText() {},
    fill() {}, stroke() {}, moveTo() {}, lineTo() {}, drawImage() {},
  });
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class {},
  });
  t.after(page.restore);
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
  let clock = 1000;
  performance.now = () => clock;
  t.after(() => { if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now; });

  const disc = createDisc(overlayCanvas);
  const collar = [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]];
  const drawAt = (z, dtMs) => {
    clock += dtMs;
    disc.setZoomAbout(z);                                     // (a hand's zoom: page-camera.js, zoomPlain. What draw is told is the zoom it came to)
    disc.draw({
      kind: 'H', chart: 'disc', print: 'chain', colors: ['#18a'], names: ['c0'], collar,
      scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], rims: [], funnels: [] },
      zoom: z, underPaint() {},
    });
    return disc.blurInfo();
  };
  drawAt(2.5, 16.7);
  const slowStep = drawAt(3.0, 120);
  assert.equal(slowStep.blurActive, true, '120 ms frame during zoom retains motion blur instead of dropping out');
  const limitHold = drawAt(32.0, 16.7);
  assert.equal(limitHold.blurActive, true);
  const atLimit = drawAt(32.0, 16.7);
  assert.equal(atLimit.blurActive, false, 'holding at the zoom=32 limit clears blur cleanly');
});

// (his ask of Wed 23 Dec 2026, 22:53, "common causes of hitches and pops", and his rule of Mon 7 Dec, "I don't want to have these sharp transitions
// between qualities while I'm looking at the picture". The last picture is shown again, moved, for a drawn one: in a slow turn it stood with no blur
// over it, a third less sharp than the drawn ones round it; and in a pinch up to 1.05 times it had the zoom's blur and the drawn ones had none)
test('the last picture is shown again, moved, only under a blur that hides it, and in a pinch the drawn ones have the blur that it has', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas, recordedPasses } = makeChainMock(), nothing = () => {};
  overlayCanvas.getContext = () => ({
    setTransform: nothing, clearRect: nothing, save: nothing, restore: nothing, beginPath: nothing, closePath: nothing, rect: nothing, clip: nothing, fill: nothing, stroke: nothing,
    fillRect: nothing, moveTo: nothing, lineTo: nothing, arc: nothing, setLineDash: nothing, quadraticCurveTo: nothing, measureText: () => ({ width: 14 }), fillText: nothing, drawImage: nothing,
  });
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const page = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} },
  });
  t.after(page.restore);
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
  let clock = 1000;
  performance.now = () => clock;
  t.after(() => { if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now; });
  const disc = createDisc(overlayCanvas);
  const collar = [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]];
  // (a turn by which the rim goes `px` CSS px in a frame)
  const turn = (px) => ({ kind: 'H', X: { k: px / (1e3 * discMaxTravelPx({ Rpx: disc.Rpx(), cx: 450, cy: 350 }, 900, 700, { k: 1e-3, br: 0, bi: 0 }, 1 / 60)), br: 0, bi: 0 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 });
  const drawn = (chart, zoom, motion, captureSharp) => {
    clock += 1000 / 60;
    disc.setZoomAbout(zoom);
    disc.draw({
      kind: 'H', chart, print: 'chain', model: null, colors: ['#18a'], names: null, marks: false, collar, zoom, motion, captureSharp,
      scene: { cones: [], lines: [], rims: [], funnels: [] },
    });
    return !!disc.blurInfo()?.blurActive;
  };
  for (const chart of ['disc', 'klein']) {
    // a turn about the middle, ever faster, from a sharp picture each time
    const shown = [];
    for (let px = 0; px <= 6; px += 0.25) {
      drawn(chart, 1, null, true);
      const passes = recordedPasses.length, ok = disc.reprojectGL({ chart, motion: px ? turn(px) : null, reprojPsu: [1, 0, 0, 0] });
      shown.push(ok ? px : null);
      if (ok) assert.ok(disc.blurInfo().blurActive && disc.blurInfo().blurSteps > 0, `${chart}, ${px} px: the moved picture has a blur`);
      else assert.ok(recordedPasses.length === passes && disc.renderPath() !== 'reproj', `${chart}, ${px} px: where it is refused nothing is drawn in its place`);
    }
    const first = shown.find((px) => px !== null);
    assert.ok(first >= 2 && first <= 3, `${chart}: the first moved picture comes at a step of ${first} px: ${shown.join(' ')}`);
    assert.ok(shown.slice(shown.indexOf(first)).every((px) => px !== null), `${chart}: and at every longer one`);
    // a pinch from half the size to twice it, the pictures drawn and moved by turns while the disc is whole
    drawn(chart, 0.5, null, true);
    for (let zoom = 0.5 * 1.03, i = 0; zoom < 2; zoom *= 1.03, i++) {
      const movedNow = i % 2 === 1 && zoom <= 1.15;
      if (movedNow) { clock += 1000 / 60; disc.setZoomAbout(zoom); assert.ok(disc.reprojectGL({ chart, motion: null, zoom, reprojPsu: [1, 0, 0, 0] }), `${chart}, ${zoom.toFixed(2)} times: moved`); }
      assert.ok(movedNow ? disc.blurInfo().blurActive : drawn(chart, zoom, null, zoom <= 1.05), `${chart}, ${zoom.toFixed(2)} times, ${movedNow ? 'moved' : 'drawn'}: the zoom's step is exposed`);
    }
  }
});
