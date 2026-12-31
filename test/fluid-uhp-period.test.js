import test from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../src/model.js';
import { chartGeom, defaultUhpAngle, uhpTranslate, unproject } from '../src/chart.js';
import { apply, mul, rot, ty, toDisc } from '../src/hyp.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { uhpPeriodPx } from '../src/fluid-gl-render.js';
import { sampleUhpFold } from '../src/fluid-quality.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { base } from '../src/plan-fluid.js';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl, mountCanvas } from './_gl-mock.js';

const view = 'k=*iii&p=k0-k1-k2&c=&chart=uhp&print=jets&tc=p3.012.021.102_t2.0.0.1&v=0_-1.6072524974_3.2640773756_0.0013939535';
function scene(hash) {
  const model = decode(hash);
  const tc = new URLSearchParams(hash).get('tc');
  tcClear();
  if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(model) });
  try {
    const domain = buildFluidDomain(model);
    return { domain, M: picToDomMatrix(model, domain).M, angle: defaultUhpAngle(model) };
  } finally { tcClear(); }
}

// Compare a display fold with an unconstrained walk, including where the
// horizon and both sides meet. Stopping at the budget is only a miss if
// the point really samples different ink.
function coverage({ domain, M, angle }, device, periodOf = () => 0) {
  const { width, height } = device.viewport;
  const G = chartGeom('uhp', width, height, angle);
  const period = periodOf(domain, M, G);
  const limit = base({ isPhone: width < 600 }, {}, {}).MAX_FOLD_STEPS;
  let left = 0, right = 0, worst = 0, samples = 0;
  for (const fy of [0.05, 0.5, 0.85, 0.95, 0.99]) {
    const point = x => apply(M, unproject(G, x, fy * height).p);
    for (let i = -16; i <= 16; i++) {
      const x = G.cx + i * (width - 1) / 32;
      const ref = foldPoint(domain, point(x), 512);
      assert.ok(ref.steps < 512);
      const tx = period ? x - period * Math.round((x - G.cx) / period) : x;
      const actual = foldPoint(domain, point(tx), limit);
      const [a, b] = toDisc(ref.q), [c, d] = toDisc(actual.q);
      worst = Math.max(worst, actual.steps);
      samples++;
      if (Math.hypot(a - c, b - d) > 1e-5) {
        if (i < 0) left++; else right++;
      }
    }
  }
  return { left, right, samples, worst };
}

test('A deep UHP cusp exceeds the direct Jets wall budget at both edges', t => {
  const s = scene(view);
  for (const device of pick('laptop,laptop-frame,ipad-chrome,pixel-10')) {
    const { left, right, samples } = coverage(s, device);
    t.diagnostic(`${device.id} direct fold missed ${left} left and ${right} right of ${samples} probes`);
    assert.ok(left && right, device.id);
  }
});

test('One complete horocycle period recovers both UHP edges within the existing budgets', () => {
  const s = scene(view);
  for (const device of pick('all')) {
    const { left, right, worst } = coverage(s, device, uhpPeriodPx);
    assert.equal(left + right, 0, device.id);
    assert.ok(worst <= 2, `${device.id} still needs ${worst} reflections`);
    const { width, height } = device.viewport;
    const G = chartGeom('uhp', width, height, s.angle);
    const { domain, M } = s;
    const limit = base({ isPhone: width < 600 }, {}, {}).MAX_FOLD_STEPS;
    const sample = px => sampleUhpFold(G, M, domain.walls, domain.walls.length, 1, limit, px);
    const raw = sample(0), reduced = sample(uhpPeriodPx(domain, M, G));
    const reference = coverage(s, device);
    assert.equal(raw.left > 0, reference.left > 0, device.id);
    assert.equal(raw.right > 0, reference.right > 0, device.id);
    assert.deepEqual([reduced.n, reduced.left, reduced.right, reduced.unknown], [10, 0, 0, 0], device.id);
  }
});

test('Use periods of the active Time + Color cover, including delayed and permuted ink', () => {
  const [device] = pick('laptop');
  const { width, height } = device.viewport;
  const plain = view.replace(/&tc=[^&]+/, '');
  const { domain, M, angle } = scene(plain);
  const G = chartGeom('uhp', width, height, angle);
  const single = uhpPeriodPx(domain, M, G);
  assert.ok(single > 0);
  for (const [tc, turns] of [
    ['t2.0.0.1', 1], ['t2.1.0.0', 2], ['c2.0.1.0', 2],
    ['p3.012.021.102', 2], ['p3.012.021.102_t2.0.1.1', 2], ['p3.012.021.012_t2.0.0.1', 2],
  ]) {
    const s = scene(plain + '&tc=' + tc);
    assert.ok(s.domain.tc, tc);
    assert.ok(Math.abs(uhpPeriodPx(s.domain, s.M, G) / single - turns) < 1e-8, tc);
    const { left, right } = coverage(s, device, uhpPeriodPx);
    assert.equal(left + right, 0, tc);
  }
});

test('Only reduce when the same horizontal translation is a symmetry for both shutter poses', () => {
  const { domain, M, angle } = scene(view);
  const { width, height } = pick('laptop')[0].viewport;
  const G = chartGeom('uhp', width, height, angle);
  const period = uhpPeriodPx(domain, M, G);
  assert.ok(period > 0);
  assert.equal(uhpPeriodPx(domain, M, G, mul(M, uhpTranslate(0.2))), period);
  assert.equal(uhpPeriodPx(domain, M, G, mul(M, ty(0.1))), 0);
  assert.equal(uhpPeriodPx(domain, M, G, mul(M, rot(1e-6))), 0);
  assert.equal(uhpPeriodPx(domain, M, G, mul(M, [-1, 0, 0, 0, 1, 0, 0, 0, 1])), 0);
  for (const yaw of [-1e-7, 1e-7, 0.4]) assert.equal(uhpPeriodPx(domain, mul(M, rot(yaw)), G), 0);
  for (const chart of ['disc', 'klein']) assert.equal(uhpPeriodPx(domain, M, chartGeom(chart, width, height)), 0);
  // (∗238c's inks stand in slots, and it has no cusp. Those of an assignment that the walls carry come round with its own `ends`: this view's six permutations of three
  //  colours at two times have twelve kinds of copy, which the grid does not hold, so its walls carry the colours since Sun 27 Dec 2026)
  assert.equal(uhpPeriodPx({ ...domain, tc: null, colorSym: { mode: 1 } }, M, G), 0);
  assert.ok(domain.tc && domain.times && domain.colorSym.mode === 3);
  assert.equal(uhpPeriodPx({ ...domain, tc: {}, ends: [] }, M, G), 0);
});

test('The UV bake and moving Jets display receive the same period and drop it after a turn', () => {
  const { domain, M, angle } = scene(view);
  const { gl, events } = createMockGl({ shaders: [FLUID_SHADERS], uniforms: 'program' });
  gl.generateMipmap ??= () => {};                          // (the veil over the cusps of a piece with an assignment has coarser copies: fluid-veil.js)
  const env = mountCanvas(gl);
  try {
    const fluid = createFluidGL(env.overlayCanvas);
    fluid.setVisible(true);
    fluid.setDomain(domain, { preserve: false, burst: false });
    const { viewport: { width: W, height: H }, dpr } = pick('laptop')[0];
    const picToDom = { kind: 'H', M };
    const args = { W, H, dpr, chart: 'uhp', uhpAngle: angle, picToDom, dark: true };
    const period = uhpPeriodPx(domain, M, chartGeom('uhp', W, H, angle));
    assert.equal(fluid.render(args), true);
    assert.equal(events.uniformsByTag.get('BAKE_DISPLAY_UV_FS').uUhpPeriod, period);
    const measured = fluid.getFidelityMetrics().uhpFold;
    assert.equal(measured.periodPx, period);
    assert.equal(measured.left + measured.right + measured.unknown, 0);
    // (one that goes no way that would be seen is drawn sharp, from places of its own; and the shutter's sharp picture is folded by the display's program)
    const slow = { ...args, before: picToDom, open: 1, taps: 4 }, bakes = () => events.drawsByTag.get('BAKE_DISPLAY_UV_FS'), was = bakes(), along = mul(rot(-angle), mul(uhpTranslate(0.05), rot(angle)));
    assert.equal(fluid.render(slow), true);
    assert.deepEqual([bakes() - was, events.uniformsByTag.get('BAKE_DISPLAY_UV_FS').uUhpPeriod, events.drawsByTag.get('DISPLAY_H_FAST_FS')], [1, period, undefined]);
    // (and says to the meter that it was exposed at one moment, where the page had asked for four)
    const { total, effective, passes } = fluid.stats().flowTaps;
    assert.deepEqual([total, effective, passes, fluid.stats().shut.taps], [1, 1, 1, 4]);
    assert.equal(fluid.render({ ...slow, before: { kind: 'H', M: mul(M, along) } }), true);
    assert.equal(events.drawsByTag.get('DISPLAY_H_FAST_FS'), 1);
    assert.ok(Math.abs(events.uniformsByTag.get('DISPLAY_H_FAST_FS').uUhpPeriod - period) < 1e-6 * period);
    assert.equal(fluid.render({ ...slow, uhpAngle: angle + 1e-6 }), true);
    assert.equal(events.uniformsByTag.get('BAKE_DISPLAY_UV_FS').uUhpPeriod, 0);
    const direct = fluid.getFidelityMetrics().uhpFold;
    assert.equal(direct.periodPx, 0);
    assert.ok(direct.left && direct.right, 'a turn can exhaust the direct fold on either edge');
  } finally { env.restore(); }
});

test('a fold that finishes on the last allowed step is complete, and missing sites stay unknown', () => {
  const { domain, M, angle } = scene(view);
  const { width, height } = pick('pixel-10')[0].viewport;
  const G = chartGeom('uhp', width, height, angle);
  const check = (g, m, walls, n) => sampleUhpFold(g, m, walls, walls.length, 1, n, 0);
  assert.equal(check({ ...G, chartId: 0 }, M, domain.walls, 28), null);
  assert.equal(check(G, M, [], 40), null);
  const invalid = check(G, M.map(() => NaN), domain.walls, 40);
  assert.equal(invalid.unknown, 2 * invalid.n);
  const nearHorizon = check({ ...G, y0: 0 }, M, domain.walls, 40);
  assert.equal(nearHorizon.unknown, 2 * nearHorizon.n);
  // Find the last step used by any of these sites with the longer
  // reference walk. Exactly that many steps must yield zero misses.

  let need = 0;
  for (const fy of [.05, .5, .85, .95, .99]) for (const margin of [.5, width / 8]) {
    for (const x of [margin, width - margin]) {
      need = Math.max(need, foldPoint(domain, apply(M, unproject(G, x, height * fy).p), 512).steps);
    }
  }
  const at = n => check(G, M, domain.walls, n);
  assert.ok(need > 1 && need <= 48);
  const full = at(need), short = at(need - 1);
  assert.equal(full.left + full.right + full.unknown, 0);
  assert.ok(short.left + short.right > 0);
});
