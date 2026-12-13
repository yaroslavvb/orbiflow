import test from 'node:test';
import assert from 'node:assert/strict';

import { createChainGL } from '../src/chain-gl.js';
import { resolveBlurPlan, tier0BlurCapOf, blurOnsetRamp } from '../src/chain-gl-geom.js';
import { softEnd } from '../src/exposure.js';

function makeChainMock() {
  let nextId = 1;
  let currentProg = null;
  const uniformNames = new Map();
  const recordedPasses = [];
  let passUniforms = {};

  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401, ARRAY_BUFFER: 0x8892, DYNAMIC_DRAW: 0x88e8, FLOAT: 0x1406,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005, INVALID_INDEX: 0xffffffff,
    ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
    getExtension: () => null,
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    deleteVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    pixelStorei: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: (p) => { currentProg = p; passUniforms = {}; },
    drawArrays: () => { recordedPasses.push({ prog: currentProg, uniforms: { ...passUniforms } }); },
    drawArraysInstanced: () => {},
    uniform1i: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
    uniform1f: (loc, v) => { if (loc) passUniforms[loc.name] = v; },
    uniform2f: (loc, x, y) => { if (loc) passUniforms[loc.name] = [x, y]; },
    uniform3f: (loc, x, y, z) => { if (loc) passUniforms[loc.name] = [x, y, z]; },
    uniform4f: (loc, x, y, z, w) => { if (loc) passUniforms[loc.name] = [x, y, z, w]; },
    uniform4fv: (loc, v) => { if (loc) passUniforms[loc.name] = Array.from(v); },
  };
  const canvas = {
    width: 1800, height: 1400, className: 'chain-gl', style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (t) => (t === 'webgl2' ? gl : null),
    addEventListener: () => {}, setAttribute: () => {}, remove: () => {},
  };
  const overlayCanvas = {
    width: 1800, height: 1400,
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {}, setAttribute: () => {},
  };
  return { canvas, overlayCanvas, recordedPasses };
}

// How far behind the pose each tap of a recorded pass stands, in seconds, read back from the matrices the shader was
// handed: a boost of rate `b` in the disc and in Klein's chart, the same as a Möbius map in the half-plane, a shift of
// `b * scalePx` pixels a second on the plane.
function tapTausOf(pass, { b, chart = 'disc', scalePx = 1 }) {
  const n = pass.uniforms.uTaps, m = pass.uniforms.uTapsMat, out = [];
  for (let j = 0; j < n; j++) {
    const o = j * 4;
    if (chart === 'plane') out.push(m[o + 2] / (b * scalePx));
    else if (chart === 'uhp') out.push(Math.asinh(Math.hypot(0.5 * (m[o + 1] + m[o + 2]), 0.5 * (m[o] - m[o + 3]))) / b);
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
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class {
    moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };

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

    // 3. UHP / Klein chart blur (runChartBlurPass): the same contract
    for (const chart of ['uhp', 'klein']) {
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
    for (const chart of ['disc', 'klein', 'uhp']) {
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
      else assert.notDeepEqual(run(1.31, 0.3, [1.1, 0, 0.45, 0]), first);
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
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  }
});

// The soft end's contract (src/exposure.js): the one-step box averaged once more over a part `soft` of the step,
// behind it. Read from the moments: none ahead of the pose and none beyond (1 + soft) steps, their middle
// (1 + soft) / 2 steps back, and as many of them up to any place as the trapezoid holds of its light.
function assertTrapezoid(moments, T, soft, label) {
  const N = moments.length, e = soft * T;
  assert.ok(moments[0] > 0, `${label}: the first moment (${moments[0]}) is behind the pose`);
  assert.ok(moments[N - 1] < T + e, `${label}: the last moment (${moments[N - 1]}) is inside ${1 + soft} steps`);
  const mean = moments.reduce((a, x) => a + x, 0) / N;
  assert.ok(Math.abs(mean - 0.5 * (T + e)) < 1e-6 * T, `${label}: the middle of the exposure is ${mean / T} steps back, wanted ${0.5 * (1 + soft)}`);
  const lightUpTo = (x) => (x <= e ? (x * x) / (2 * e * T) : x <= T ? (x - 0.5 * e) / T : 1 - ((T + e - x) ** 2) / (2 * e * T));
  let worst = 0;
  moments.forEach((at, k) => { worst = Math.max(worst, Math.abs((k + 0.5) / N - lightUpTo(at))); });
  assert.ok(worst < 0.01, `${label}: the moments follow the trapezoid's light to ${worst.toFixed(4)}`);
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
  // The rule is src/exposure.js: none up to 24 CSS px a frame, a whole step from 72, never more than the shutter's
  // frames less one, never more than the step before over this one. The pane's two passes make it by laying the
  // second across 1 + m parts of the first's step instead of one (chain-gl-geom.js, "the soft end of a fast frame's
  // exposure"). His words, Fri 11 Dec 2026: "I want things to look smooth at 60 Hz no matter what the speed is".
  const prevDoc = globalThis.document, prevWin = globalThis.window, prevPath2D = globalThis.Path2D;
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {} };
  const frameT = 1 / 60;
  let clock = 1000;
  try {
    performance.now = () => clock;
    for (const touch of [false, true]) {
      const { canvas, overlayCanvas, recordedPasses } = makeChainMock();
      globalThis.document = { createElement: () => canvas };
      globalThis.window = { devicePixelRatio: 2, matchMedia: (q) => ({ matches: touch && q === '(pointer: coarse)' }) };
      const chain = createChainGL(overlayCanvas);
      assert.ok(chain && chain.isReady());
      const target = chain.getBlurTarget(1800, 1400, 0, 2, 0);
      const who = touch ? 'touch' : 'mouse';
      // A frame of the disc whose picture goes `stepPx` CSS px in its step, a frame after the one before.
      const frame = (stepPx, { chart = 'disc', kind = 'H', b = 1.2, motion = {}, late = 1 } = {}) => {
        clock += 1000 * frameT * late;
        recordedPasses.length = 0;
        const m = { X: { k: 0, br: b, bi: 0 }, open: Math.max(2, late) * frameT, step: late * frameT, frameT, tent: true, taps: 12, ...motion };
        const res = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
          W: 900, H: 700, dpr: 2, kind, chart, scaleE: 200, motion: m, travelPx: stepPx * (m.open / Math.min(m.step, m.open)),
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
        assertTrapezoid(fr.moments, fr.T, fr.soft, label);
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

      // eps 0. Up to 24 px a frame nothing changes, however long the picture has been moving.
      rest();
      for (const px of [13, 20, 24]) { frame(px); expectBox(`${who}, a steady ${px} px a frame`, frame(px)); }

      // eps 0.5, at 48 px a frame: the first moving frame is the box, the frames after it are soft by half a step.
      rest();
      expectBox(`${who}, the first frame of a fast move`, frame(48));
      const half = frame(48);
      assert.equal(softEnd(48), 0.5);
      expectSoft(`${who}, a steady 48 px a frame`, half, 0.5);
      assert.equal(half.m * 2, half.n1);
      if (touch) assert.deepEqual([half.n1, half.m, half.n2], [24, 12, 23]); else assert.deepEqual([half.n1, half.m, half.n2], [36, 18, 34]);
      expectSoft(`${who}, the frame after`, frame(48), 0.5);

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
      for (const [chart, kind, b] of [['uhp', 'H', 1.0], ['klein', 'H', 1.0], ['plane', 'E', 3.0]]) {
        rest();
        expectBox(`${who}, ${chart}: the first frame`, frame(60, { chart, kind, b }));
        expectSoft(`${who}, ${chart}: a steady 60 px a frame`, frame(60, { chart, kind, b }), 0.75);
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
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  }
});

test('createDisc exposes disc.lodState() tracking full vs coarse-collar/drs/domain-stretch quality transitions', async () => {
  const { createDisc } = await import('../src/disc.js');
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class {
    moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {}
  };
  const make2dCtx = () => ({
    setTransform: () => {}, clearRect: () => {}, save: () => {}, restore: () => {},
    beginPath: () => {}, arc: () => {}, rect: () => {}, clip: () => {}, fill: () => {},
    stroke: () => {}, fillRect: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {},
    quadraticCurveTo: () => {}, drawImage: () => {}, setLineDash: () => {},
  });
  const mkCanvas = () => ({
    width: 800, height: 800, style: {}, parentElement: { insertBefore: () => {} },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    getContext: (t) => (t === '2d' ? make2dCtx() : null),
    addEventListener: () => {}, setAttribute: () => {}, remove: () => {},
  });
  globalThis.document = { createElement: () => mkCanvas() };
  globalThis.window = { devicePixelRatio: 2, addEventListener: () => {}, matchMedia: () => ({ matches: false }) };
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
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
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

test('flat Clocks keep drawing the moving mesh without clearing the empty overlay on every pan', async (t) => {
  const { createDisc } = await import('../src/disc.js');
  const { canvas, overlayCanvas } = makeChainMock();
  const clearRect = t.mock.fn();
  overlayCanvas.getContext = () => ({ setTransform() {}, clearRect });
  overlayCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700 });
  const prevDoc = globalThis.document, prevWin = globalThis.window;
  t.after(() => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  });
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) };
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
  const prev = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
  t.after(() => {
    for (const [key, val] of Object.entries(prev)) {
      if (val === undefined) delete globalThis[key]; else globalThis[key] = val;
    }
  });
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) };
  globalThis.Path2D = class {};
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
