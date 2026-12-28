// The shutter's taps in the plane are made in one place (chain-gl-geom.js, fillPlaneTapMats). Two passes laid them,
// each with its own loop: chain-gl.js's fast plane pass (with a zoom over the span) and the fluid's plane pass
// (fluid-gl-render.js, none). The helper must give both loops' numbers to the last bit, so that a picture made with it
// is the one made before; the two loops are kept below, word for word as they stood (Sun 13 Dec 2026), as the
// reference. The refactor's audit, row R2-06: his typed word of Sun 13 Dec 2026, 13:07, "refactor things without
// changing functionality".
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillPlaneTapMats } from '../src/chain-gl-geom.js';
import { FLOW_MAX_TAPS } from '../src/chain-gl-shaders.js';

/** chain-gl.js runFastPlaneBlurPass, its taps (the uniforms' values gathered instead of set). */
function chainLoop(tapsMatBuf, X, tau0, tau1, taps, jit, phase, scalePx, opts) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const z0 = opts.z0 || 0, z1 = opts.z1 || 0, hasZoom = Math.abs(z0) + Math.abs(z1) > 1e-6;
  const pureTrans = Math.abs(k) < 1e-6 && !hasZoom;
  let jitStep;
  const dt = (tau1 - tau0) / taps, dz = (z1 - z0) / taps, off = jit ? 0 : phase;
  if (pureTrans) {
    jitStep = [dt * br * scalePx, dt * bi * scalePx, 0, 0];
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt, o = j * 4;
      tapsMatBuf[o] = 1; tapsMatBuf[o + 1] = 0; tapsMatBuf[o + 2] = tau * br * scalePx; tapsMatBuf[o + 3] = tau * bi * scalePx;
    }
  } else {
    jitStep = [2 * k * dt, br, bi, dt];
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt, th = 2 * k * tau;
      const zScale = hasZoom ? Math.exp(z0 + (j + off) * dz) : 1;
      const c = Math.cos(th), s = Math.sin(th);
      const A = Math.abs(th) > 1e-4 ? s / th : 1 - (th * th) / 6;
      const B = Math.abs(th) > 1e-4 ? (1 - c) / th : 0.5 * th;
      const o = j * 4;
      tapsMatBuf[o] = c * zScale; tapsMatBuf[o + 1] = s * zScale;
      tapsMatBuf[o + 2] = tau * (br * A - bi * B) * zScale; tapsMatBuf[o + 3] = tau * (br * B + bi * A) * zScale;
    }
  }
  return { pureTrans, jitStep };
}

/** fluid-display-flat-shut.js runPlanePass, its taps (pureTrans is made once outside the pass there). */
function fluidLoop(flowTapsBuf, flowXE, tau0, tau1, taps, jitterOn, scaleE) {
  const kx = flowXE.k || 0, br = flowXE.br || 0, bi = flowXE.bi || 0;
  const pureTrans = Math.abs(kx) < 1e-6;
  let jitStep;
  const dt = (tau1 - tau0) / taps;
  const jOff = jitterOn ? 0.0 : 0.5;
  if (pureTrans) {
    jitStep = [dt * br * scaleE, dt * bi * scaleE, 0, 0];
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + jOff) * dt;
      const o4 = j * 4;
      flowTapsBuf[o4] = 1; flowTapsBuf[o4 + 1] = 0;
      flowTapsBuf[o4 + 2] = tau * br * scaleE;
      flowTapsBuf[o4 + 3] = tau * bi * scaleE;
    }
  } else {
    jitStep = [2 * kx * dt, br, bi, dt];
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + jOff) * dt;
      const th = 2 * kx * tau;
      const cc = Math.cos(th), ss = Math.sin(th);
      const A = Math.abs(th) > 1e-4 ? ss / th : 1 - (th * th) / 6;
      const B = Math.abs(th) > 1e-4 ? (1 - cc) / th : 0.5 * th;
      const o4 = j * 4;
      flowTapsBuf[o4] = cc; flowTapsBuf[o4 + 1] = ss;
      flowTapsBuf[o4 + 2] = tau * (br * A - bi * B);
      flowTapsBuf[o4 + 3] = tau * (br * B + bi * A);
    }
  }
  return { pureTrans, jitStep };
}

// Motions: no turn, turns below the pure slide's threshold (1e-6) and above it, turns whose angle over a span crosses
// the series' threshold (|th| = 1e-4) between taps, fast turns; slides of every size; a motion with no fields.
const KS = [0, -0, 1e-7, -9e-7, 1.1e-6, -5e-6, 3e-4, 0.003, -0.003, 0.3, -2.5, 40];
const SLIDES = [[0, 0], [0.7, 0], [0, -1.3], [3.1, -0.45], [-1200, 750.5]];
const SPANS = [[0, 1 / 120], [0, 1 / 60], [0, 1 / 30], [0, 0.25], [0, 1.7], [0.004, 0.019]];
const TAPS = [1, 2, 5, 12, 13, FLOW_MAX_TAPS];
const SCALES = [1, 37.5, 412.25];
// zooms over the span: none, one under the threshold (|z0| + |z1| <= 1e-6), small, a zoom out, one from an offset
const ZOOMS = [[0, 0], [0, 4e-7], [0, 2e-6], [0, 0.03], [0, -0.2], [-0.05, 0.11]];

// (a zero has no sign here. Since Fri 18 Dec 2026, 6e90a02d, a turn may begin at an angle of its own, which a frieze's ring asks for and the
// slides here do not: a turn of -0 radians on from 0 is one of 0. The shader multiplies these numbers and adds them up: to it the two are one)
const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b));
const sameBits = (a, b, n, what) => {
  for (let i = 0; i < n; i++) if (!same(a[i], b[i])) assert.fail(`${what}: entry ${i}: ${a[i]} against ${b[i]}`);
};

test('the plane pass\'s taps (chain-gl.js) come out of fillPlaneTapMats to the last bit, with a zoom and without', () => {
  const mine32 = new Float32Array(FLOW_MAX_TAPS * 4), ref32 = new Float32Array(FLOW_MAX_TAPS * 4);
  const mine64 = new Float64Array(FLOW_MAX_TAPS * 4), ref64 = new Float64Array(FLOW_MAX_TAPS * 4);
  const js = new Float64Array(4);
  let cases = 0;
  for (const k of KS) for (const [br, bi] of SLIDES) {
    const X = { k, br, bi };
    for (const [tau0, tau1] of SPANS) for (const taps of TAPS) for (const jit of [false, true]) for (const phase of [0, 0.5]) {
      for (const scalePx of SCALES) for (const [z0, z1] of ZOOMS) {
        const what = JSON.stringify({ X, tau0, tau1, taps, jit, phase, scalePx, z0, z1 });
        const off = jit ? 0 : phase;
        mine64.fill(NaN); ref64.fill(NaN);
        const got = fillPlaneTapMats(mine64, js, X, tau0, tau1, taps, off, scalePx, z0, z1);
        const want = chainLoop(ref64, X, tau0, tau1, taps, jit, phase, scalePx, { z0, z1 });
        assert.equal(got, want.pureTrans, what);
        sameBits(js, want.jitStep, 4, what + ' uJitStep');
        sameBits(mine64, ref64, FLOW_MAX_TAPS * 4, what);   // (and nothing written past the taps: both NaN there)
        fillPlaneTapMats(mine32, js, X, tau0, tau1, taps, off, scalePx, z0, z1);
        chainLoop(ref32, X, tau0, tau1, taps, jit, phase, scalePx, { z0, z1 });
        sameBits(mine32, ref32, taps * 4, what + ' as uploaded');
        cases++;
      }
    }
  }
  // (with no fields the motion is no motion: a pure slide of nothing)
  assert.equal(fillPlaneTapMats(mine64, js, {}, 0, 1 / 60, 3, 0.5, 10), true);
  sameBits(mine64, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 12, 'no motion');
  assert.ok(cases > 100000, `${cases} cases`);
});

test('the fluid\'s plane pass (no zoom) has the same taps: fillPlaneTapMats with z0 = z1 = 0 gives its bits', () => {
  const mine = new Float32Array(FLOW_MAX_TAPS * 4), ref = new Float32Array(FLOW_MAX_TAPS * 4);
  const mine64 = new Float64Array(FLOW_MAX_TAPS * 4), ref64 = new Float64Array(FLOW_MAX_TAPS * 4);
  const js = new Float64Array(4);
  for (const k of KS) for (const [br, bi] of SLIDES) {
    const X = { k, br, bi };
    for (const [tau0, tau1] of SPANS) for (const taps of TAPS) for (const jitterOn of [false, true]) for (const scaleE of SCALES) {
      const what = JSON.stringify({ X, tau0, tau1, taps, jitterOn, scaleE });
      mine64.fill(NaN); ref64.fill(NaN);
      const got = fillPlaneTapMats(mine64, js, X, tau0, tau1, taps, jitterOn ? 0 : 0.5, scaleE);
      const want = fluidLoop(ref64, X, tau0, tau1, taps, jitterOn, scaleE);
      assert.equal(got, want.pureTrans, what);
      sameBits(js, want.jitStep, 4, what + ' uJitStep');
      sameBits(mine64, ref64, FLOW_MAX_TAPS * 4, what);
      mine.fill(0); ref.fill(0);
      fillPlaneTapMats(mine, js, X, tau0, tau1, taps, jitterOn ? 0 : 0.5, scaleE);
      fluidLoop(ref, X, tau0, tau1, taps, jitterOn, scaleE);
      sameBits(mine, ref, FLOW_MAX_TAPS * 4, what + ' as uploaded');
    }
  }
});
