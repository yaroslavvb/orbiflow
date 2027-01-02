import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WIDE_PIECE,
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  wantAdaptiveSimRes,
  wantAdaptiveDyeRes,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid,
  sphereDyeCoverage,
  computeBrushNormalization,
  resolveViscosityTuning,
  movingScale,
  regionPpt,
} from '../src/fluid-quality.js';
import { CHARTS, chartGeom } from '../src/chart.js';
import { bindHypScreenUniforms } from '../src/fluid-display-uniforms.js';
import { SPHERE_CHARTS, sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { createFidelityTracker, fidelityTitle } from '../src/fidelity.js';
import { quatToMat3 } from '../src/sphere.js';
import { apply3, mul3, transpose3 } from '../src/gl-math.js';

// A window and its sharpness estimate can agree with each other while
// pointing away from the camera. Check each against the display map.
const rotations = [
  [-0.5390438, -0.5367968, 0.4400841, 0.4770817], // 222
  [-0.1150629, -0.8998239, 0.270005, 0.3227611], // 532
  [0.2487456, 0.5199442, 0.8109169, 0.1009821], // ×
].map(quatToMat3);

test('iPad Jets 16795–6: a fully composited coarse patch stays visible to the bar and report', () => {
  const view = quatToMat3([0.0187918, 0.1542007, 0.0148396, 0.9877494]);
  const opts = { W: 1376, H: 894, zoom: 1.216, dpr: 2237 / 1376, view, dyeRes: 1024, dyeFaceRes: 512 };
  const { B } = computeSphereChildPlan('globe', opts);
  const tracker = createFidelityTracker();
  const measure = (blendWeight, dyeRes = 768) => computeViewportPptGrid({ kind: 'S' }, 'globe', {
    ...opts, sphereChild: { B, halfR: 2 ** (-1 / 3), dyeRes, active: true, blendWeight },
  });
  const grid = measure(1);
  // (until Thu 31 Dec 2026 it was 1.62 in px of the screen, of the finer of the two inks, whichever is seen)
  assert.equal(grid.worstPpt.toFixed(2), '3.43', 'the same 2.11, in px of the screen');
  assert.equal(measure(0).worstPpt.toFixed(2), '1.62', 'and without the patch the ball\'s own ink, as the card counts it');
  assert.equal(grid.dyeFootprintCssPx.toFixed(2), '2.11', 'whole 768 texture spans 1.587 stereographic units');
  assert.ok(measure(0).dyeFootprintCssPx < measure(0.5).dyeFootprintCssPx);
  assert.ok(measure(0.5).dyeFootprintCssPx < grid.dyeFootprintCssPx);
  assert.ok(measure(1, 2048).dyeFootprintCssPx < measure(0).dyeFootprintCssPx);
  const second = quatToMat3([-0.0786326, 0.2552974, -0.0025502, 0.9636564]);
  for (const [id, pose] of [[16795, view], [16796, second]]) {
    const current = computeViewportPptGrid({ kind: 'S' }, 'globe', {
      ...opts, view: pose,
      sphereChild: { B: transpose3(pose), halfR: 2 ** (-1 / 3), active: true, dyeRes: 768, blendWeight: 1 },
    });
    tracker.sampleMetrics({ source: 'fluid-s', ppt: current.worstPpt, ...current });
    assert.equal(tracker.get().grade, 'blurry', String(id));
    assert.match(fidelityTitle(tracker.get()), /2\.11 CSS px/);
    assert.equal(tracker.get({ episode: true }).peakDyeFootprintCssPx, current.dyeFootprintCssPx);
    tracker.resetReportWindow();
  }
  tracker.sampleMetrics({ source: 'fluid-h', ppt: 0.92 });
  const disc = tracker.get({ episode: true });
  assert.equal(disc.grade, 'sharp', '16797 · disc');
  assert.equal(disc.dyeFootprintCssPx, undefined);
  assert.equal(disc.peakDyeFootprintCssPx, undefined);
});

test('cube faces, the visible zoom patch and the feathered border use the displayed scale across sphere charts', () => {
  assert.equal(sphereDyeCoverage(0.5, 1), 0);
  assert.equal(sphereDyeCoverage(0.3, 0.7), 0.7);
  assert.ok(Math.abs(sphereDyeCoverage(0.5 - 0.004 - 0.085 / 2, 0.6) - 0.3) < 1e-10);
  const opts = { W: 1705, H: 1082, zoom: 1, dyeRes: 1536, dyeFaceRes: 768 };
  for (const chart of SPHERE_CHARTS) {
    const measure = extra => computeViewportPptGrid({ kind: 'S' }, chart, { ...opts, ...extra });
    const one = measure({ dpr: 1 }), two = measure({ dpr: 2 });
    assert.ok(one.dyeFootprintCssPx > 0, chart);
    assert.equal(two.dyeFootprintCssPx, one.dyeFootprintCssPx, 'CSS spacing is independent of render scale');
    for (const view of rotations) assert.ok(Number.isFinite(measure({ view }).dyeFootprintCssPx), chart);
  }
  const { Rpx } = sphereChartGeom('globe', opts.W, opts.H);
  const centre = computeViewportPptGrid({ kind: 'S' }, 'globe', opts);
  assert.equal(centre.dyeFootprintCssPx, 2 * Rpx / 768);
  const tracker = createFidelityTracker();
  tracker.sampleMetrics({ source: 'fluid-s', ppt: 1.32, ...centre });
  assert.equal(tracker.get().grade, 'sharp', 'wide laptop globe');
});

// Independent of the closed-form projection. Differentiate the cube UV
// lookup in screen pixels, keeping all four neighbours on the same face.
test('rotated cube spacing matches the measured screen-to-texture Jacobian', () => {
  for (const chart of SPHERE_CHARTS) for (const view of rotations) {
    const W = 1376, H = 894, zoom = 1.216, dyeFaceRes = 512;
    const g = sphereChartGeom(chart, W, H, null, zoom);
    const grid = computeViewportPptGrid({ kind: 'S' }, chart, { W, H, zoom, view, dyeFaceRes });
    const world = (x, y) => apply3(transpose3(view), unprojectSphere(g, x, y).p);
    const step = ({ sx, sy }) => {
      const magnitude = world(sx, sy).map(Math.abs);
      const axis = magnitude.indexOf(Math.max(...magnitude));
      const uv = (x, y) => {
        const v = world(x, y);
        return v.filter((_, i) => i !== axis).map(c => c * dyeFaceRes / (2 * v[axis]));
      };
      const eps = 0.001;
      const diff = (left, right) => right.map((v, i) => (v - left[i]) / (2 * eps));
      const [a, c] = diff(uv(sx - eps, sy), uv(sx + eps, sy));
      const [b, d] = diff(uv(sx, sy - eps), uv(sx, sy + eps));
      return 2 / Math.abs(Math.hypot(a + d, c - b) - Math.hypot(a - d, c + b));
    };
    const values = grid.samples.map(step).sort((a,b) => a - b);
    const k = 0.95 * (values.length - 1), f = k % 1;
    const p95 = (1 - f) * values[Math.floor(k)] + f * values[Math.ceil(k)];
    const expected = Math.max(step({ sx: g.cx, sy: g.cy }), p95);
    assert.ok(Math.abs(grid.dyeFootprintCssPx - expected) < 0.001, chart + ' ' + grid.dyeFootprintCssPx + ' vs ' + expected);
  }
});

test('rotated sphere zoom looks at the displayed centre and carries both tangent directions with it', () => {
  for (const chart of SPHERE_CHARTS) {
    const opts = { zoom: 2.4, peircePan: [0.21, -0.14] };
    const reference = computeSphereChildPlan(chart, opts);
    for (const view of rotations) {
      const plan = computeSphereChildPlan(chart, { ...opts, view });
      const { Gs, lookDir } = plan;
      const center = unprojectSphere(Gs, Gs.cx, Gs.cy).p;
      assert.ok(apply3(view, lookDir).every((v, i) => Math.abs(v - center[i]) < 1e-9), chart);
      for (const key of ['e1', 'e2']) {
        const shown = apply3(view, plan[key]);
        assert.ok(shown.every((v, i) => Math.abs(v - reference[key][i]) < 1e-9), chart + ' ' + key);
      }
    }
  }
});

test('the sphere quality grid credits only the zoom patch actually covering the picture', () => {
  for (const chart of SPHERE_CHARTS) {
    const opts = { W: 800, H: 600, dpr: 2, dyeRes: 256, zoom: 2.4 };
    const { B } = computeSphereChildPlan(chart, opts);
    const grid = (view, basis) => computeViewportPptGrid({ kind: 'S' }, chart, {
      ...opts, view, sphereChild: { B: basis, active: true, halfR: 0.2, dyeRes: 1024, blendWeight: 1 },
    });
    const expected = grid(null, B);
    for (const view of rotations) {
      const actual = grid(view, mul3(transpose3(view), B));
      assert.ok(Math.abs(expected.centerPpt - actual.centerPpt) < 1e-9, chart);
      assert.ok(actual.samples.every((s, i) => Math.abs(s.ppt - expected.samples[i].ppt) < 1e-9), chart);
    }
  }
});

test('wantAdaptiveSimRes matches Wave 1 sim resolution rules across H/E/S and phone/desktop', () => {
  assert.equal(wantAdaptiveSimRes(null), 160);
  assert.equal(wantAdaptiveSimRes({ kind: 'S' }, 'globe', { isPhone: true }), 128);
  assert.equal(wantAdaptiveSimRes({ kind: 'E', rosette: { rim: 0.9 } }, 'plane', { isPhone: false }), 256);
  assert.equal(wantAdaptiveSimRes({ kind: 'E', rosette: { rim: 0.9 } }, 'plane', { isPhone: true }), 160);
  assert.equal(wantAdaptiveSimRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'klein', { isPhone: false }), 224);
  assert.equal(wantAdaptiveSimRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'disc', { isPhone: false }), 160);
  assert.equal(wantAdaptiveSimRes({ kind: 'H', domHalf: [0.9, 0.9] }, 'disc', { isPhone: false }), 224);
  assert.equal(wantAdaptiveSimRes({ kind: 'H', domHalf: [0.9, 0.9] }, 'disc', { displayFilter: 'bilinear' }), 160);
  assert.equal(wantAdaptiveSimRes({ kind: 'H', domHalf: [0.9, 0.9] }, 'disc', { stepRate: 2 }), 160);
});

test('wantAdaptiveDyeRes matches Wave 1 dye resolution rules and zoom hysteresis', () => {
  assert.equal(WIDE_PIECE, 0.85);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E', rosette: { rim: 0.9 } }, 'plane', 1, { isPhone: false }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E', rosette: { rim: 0.9 } }, 'plane', 1, { isPhone: true }), 768);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E', frieze: false }, 'plane', 1, { isPhone: true }), 384);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E', frieze: true }, 'plane', 1, { isPhone: true }), 384, 'a strip as a wallpaper (256 until Sun 27 Dec 2026)');
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'klein', 1, { isPhone: true }), 512);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'disc', 1.6, { currentDyeRes: 512 }), 512);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'disc', 1.6, { currentDyeRes: 1024 }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.4, 0.4] }, 'disc', 1.8, { currentDyeRes: 512 }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.88, 0.88] }, 'disc', 1, { isPhone: false }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.88, 0.88] }, 'uhp', 1, { isPhone: false }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.88, 0.88] }, 'disc', 1, { displayFilter: 'bilinear' }), 512);
});

test('computeViewportPptGrid covers all H, S, and E charts and detects upper-viewport UHP & off-center magnification', () => {
  const hDom = { kind: 'H', domCenter: [0, 0], domHalf: [0.6, 0.6], walls: [] };
  for (const chart of CHARTS) {
    const res = computeViewportPptGrid(hDom, chart, { W: 640, H: 640, dyeRes: 512 });
    assert.ok(Number.isFinite(res.centerPpt) && res.centerPpt > 0, `${chart} centerPpt finite > 0`);
    assert.ok(Number.isFinite(res.worstPpt) && res.worstPpt >= res.centerPpt - 1e-9, `${chart} worstPpt >= centerPpt`);
    assert.ok(res.samples.length >= 9, `${chart} has samples`);
  }
  const uhpRes = computeViewportPptGrid(hDom, 'uhp', { W: 640, H: 640, dyeRes: 512 });
  assert.ok(uhpRes.worstPpt > uhpRes.centerPpt * 1.5, `UHP upper viewport y should magnify worstPpt (${uhpRes.worstPpt.toFixed(2)} vs ${uhpRes.centerPpt.toFixed(2)})`);

  const sDom = { kind: 'S' };
  for (const chart of ['globe', 'stereo', 'peirce', 'lee', 'mercator']) {
    const res = computeViewportPptGrid(sDom, chart, { W: 640, H: 640, dyeRes: 512 });
    assert.ok(Number.isFinite(res.centerPpt) && res.centerPpt > 0, `${chart} centerPpt finite > 0`);
    assert.ok(Number.isFinite(res.worstPpt) && res.worstPpt >= res.centerPpt - 1e-9, `${chart} worstPpt >= centerPpt`);
    assert.ok(res.samples.length >= 9, `${chart} has samples`);
  }

  const eDom = { kind: 'E', e1: [2, 0], e2: [0, 2] };
  for (const chart of ['plane', 'proj', 'riemann']) {
    const res = computeViewportPptGrid(eDom, chart, { W: 640, H: 640, dyeRes: 512 });
    assert.ok(Number.isFinite(res.centerPpt) && res.centerPpt > 0, `wallpaper ${chart} centerPpt`);
    assert.ok(res.worstPpt >= res.centerPpt - 1e-9);
    assert.ok(res.samples.length >= 9);
  }
  const friezeRes = computeViewportPptGrid({ kind: 'E', frieze: true, e1: [2, 0], e2: [0, 2] }, 'ring', { W: 640, H: 640, dyeRes: 512, subtype: 'frieze' });
  assert.ok(friezeRes.worstPpt > friezeRes.centerPpt, 'frieze ring outer edge worstPpt > centerPpt');

  const zoomed = computeViewportPptGrid(eDom, 'plane', { W: 640, H: 640, dyeRes: 512, zoom: 3 });
  const unzoomed = computeViewportPptGrid(eDom, 'plane', { W: 640, H: 640, dyeRes: 512, zoom: 1 });
  assert.ok(Math.abs(zoomed.centerPpt / unzoomed.centerPpt - 3) < 1e-6, 'zoom scales PPT linearly');
});

test('computeBrushNormalization scales brush radius smoothly with zoom and chart', () => {
  const domH = { kind: 'H', splatRadius: 0.14 };
  const b1 = computeBrushNormalization(1, domH, 'disc');
  const b4 = computeBrushNormalization(4, domH, 'disc');
  const bKlein = computeBrushNormalization(1, domH, 'klein');
  assert.ok(b4.splatRadius < b1.splatRadius, 'zooming in reduces world-space brush radius');
  assert.ok(bKlein.splatRadius < b1.splatRadius, 'klein chart normalizes brush radius');
  assert.ok(b1.dyeRadius > 0 && b1.dyeRadius < b1.splatRadius);
  assert.ok(b4.velGain > 1.5 && b4.alphaGain > 1.2, 'zoomed brush amplifies velocity and dye alpha');
});

test('euclid-3views adaptive grid upgrades and child plan helpers', () => {
  assert.equal(wantAdaptiveSimRes({ kind: 'E' }, 'proj', { isPhone: true }), 160);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E' }, 'riemann', 1, { isPhone: false }), 1024);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E' }, 'ring', 1, { isPhone: true }), 512);
  assert.equal(CHILD_PPT_THRESHOLD, 1.45);
  assert.equal(SPHERE_CHILD_PPT_THRESHOLD, 1.60);

  const disc4 = computeHypChildPlan('disc', { W: 1280, H: 800, zoom: 4 });
  assert.ok(disc4.wantHalfR > 0.15 && disc4.wantHalfR < 0.50, `3333 disc 4x frames tightly (halfR=${disc4.wantHalfR})`);
  const uhp1 = computeHypChildPlan('uhp', { W: 1280, H: 800, zoom: 1 });
  assert.ok(uhp1.vCenter > 1.5, `UHP biases child frame upward (vCenter=${uhp1.vCenter})`);
  const klein2 = computeHypChildPlan('klein', { W: 1280, H: 800, zoom: 2 });
  assert.ok(klein2.wantHalfR > 0.1 && klein2.wantHalfR < 0.92);

  const spGlobe = computeSphereChildPlan('globe', { W: 1280, H: 800, zoom: 4 });
  assert.equal(spGlobe.B.length, 9);
  assert.ok(spGlobe.wantHalfR > 0.08 && spGlobe.wantHalfR < 0.55);

  const pCenter = computeSphereChildPlan('peirce', { W: 412, H: 915, zoom: 6, peircePan: [0, 0] });
  const pCornerA = computeSphereChildPlan('peirce', { W: 412, H: 915, zoom: 6, peircePan: [0.9, 0.9] });
  const pCornerB = computeSphereChildPlan('peirce', { W: 412, H: 915, zoom: 6, peircePan: [1.8, 0.0] });
  // (by which a window comes and goes: so no slide brings one. Its side was that at every place until Thu 31 Dec 2026, up to four times what a corner asks for: test/ball-window.test.js)
  assert.ok(Math.abs(pCenter.gateHalfR - pCornerA.gateHalfR) < 1e-12 && Math.abs(pCenter.gateHalfR - pCornerB.gateHalfR) < 1e-12,
    `Peirce gateHalfR stays pan-invariant across branch corners (${pCenter.gateHalfR}, ${pCornerA.gateHalfR}, ${pCornerB.gateHalfR})`);
  for (const at of [pCenter, pCornerA, pCornerB]) assert.ok(at.wantHalfR <= at.gateHalfR + 1e-12, `and no place asks for more (${at.wantHalfR})`);
  assert.ok(Math.abs(pCornerB.wantHalfR - 0.5 * pCornerB.gateHalfR) < 1e-9 && pCornerA.wantHalfR < 0.8 * pCenter.wantHalfR, `by a corner, where the sheet is large, a window is small, and stays at half of the most (${pCornerB.wantHalfR})`);
  const pZ4m = computeSphereChildPlan('peirce', { W: 412, H: 915, zoom: 4, peircePan: [0, 0] });
  const pZ8m = computeSphereChildPlan('peirce', { W: 412, H: 915, zoom: 8, peircePan: [0, 0] });
  assert.ok(pZ4m.wantHalfR > pCenter.wantHalfR && pCenter.wantHalfR > pZ8m.wantHalfR, 'Peirce wantHalfR shrinks monotonically once below 0.92 cap on tall phones');
  const pZ2sq = computeSphereChildPlan('peirce', { W: 800, H: 800, zoom: 2, peircePan: [0, 0] });
  const pZ4sq = computeSphereChildPlan('peirce', { W: 800, H: 800, zoom: 4, peircePan: [0, 0] });
  const pZ6sq = computeSphereChildPlan('peirce', { W: 800, H: 800, zoom: 6, peircePan: [0, 0] });
  assert.ok(pZ2sq.wantHalfR > pZ4sq.wantHalfR && pZ4sq.wantHalfR > pZ6sq.wantHalfR, 'Peirce wantHalfR shrinks monotonically with zoom on 800x800');

  const hDom = { kind: 'H', domCenter: [0, 0], domHalf: [0.6, 0.6], walls: [] };
  const parentOnly = computeViewportPptGrid(hDom, 'uhp', { W: 1280, H: 800, dyeRes: 512 });
  const withChild = computeViewportPptGrid(hDom, 'uhp', {
    W: 1280,
    H: 800,
    dyeRes: 512,
    hypChild: { active: true, halfR: uhp1.wantHalfR, dyeRes: 1024, blendWeight: 1, invC: uhp1.Cinv },
  });
  assert.ok(withChild.worstPpt < parentOnly.worstPpt * 0.7, `UHP child slashes worstPpt (${parentOnly.worstPpt.toFixed(2)} -> ${withChild.worstPpt.toFixed(2)})`);
});

test('733 Jets disc measures the velocity samples driving the fine dye, including when the parent is finer', () => {
  const measure = (chart, blendWeight, simRes, dyeRes = 1536) => computeViewportPptGrid(
    { kind: 'H', domHalf: [0.55, 0.55], walls: [] }, chart, {
      W: 1615, H: 963, dpr: 2, zoom: 1.154, simRes: 160, dyeRes: 1024,
      hypChild: { active: true, halfR: 0.92, dyeRes, simRes, blendWeight },
    });
  const seen = measure('disc', 1, 192);
  const diameter = 0.94 * 1926 * 1.154;
  assert.ok(Math.abs(seen.centerPpt - diameter * 0.92 / 1536) < 1e-9);
  assert.ok(Math.abs(seen.centerSimPpt - diameter * 0.92 / 192) < 1e-9);
  assert.ok(seen.centerSimPpt > 10 && seen.simPpt >= seen.centerSimPpt);
  assert.ok(seen.centerPpt * 1024 / 160 < 8.1, 'the old estimate used the parent ratio');
  for (const chart of ['disc', 'klein', 'uhp']) {
    const parent = measure(chart, 0, 192), child = measure(chart, 1, 192);
    const half = measure(chart, 0.5, 192);
    assert.ok(Math.abs(half.centerSimPpt - (parent.centerSimPpt + child.centerSimPpt) / 2) < 1e-9);
    assert.equal(measure(chart, 1, 192, 768).centerSimPpt, child.centerSimPpt);
    assert.ok(Math.abs(measure(chart, 1, 512).centerSimPpt - child.centerSimPpt * 192 / 512) < 1e-9);
    assert.equal(measure(chart, 1, 512).centerPpt, child.centerPpt);
  }
});

test('resolveViscosityTuning preserves Dec 5 defaults at 0.5, keeps Jets cascade 0, and scales grid smoothing cleanly', () => {
  const def = resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: 0.5, simRes: 160 });
  assert.equal(def.viscosity, 0.5);
  assert.ok(Math.abs(def.velFade - 0.992) < 1e-12);
  assert.ok(Math.abs(def.curl - 6) < 1e-12);
  assert.equal(def.cascadeScale, 0);

  const low = resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: 0, simRes: 160 });
  const high = resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: 1, simRes: 160 });
  assert.ok(low.velFade > def.velFade && def.velFade > high.velFade);
  assert.ok(low.curl > def.curl && def.curl > high.curl);
  assert.ok(low.velSmooth < def.velSmooth && def.velSmooth < high.velSmooth);
  assert.equal(low.cascadeScale, 0);
  assert.equal(high.cascadeScale, 0);

  const s160 = resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: 0.5, simRes: 160 });
  const s256 = resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: 0.5, simRes: 256 });
  assert.ok(s256.velSmooth > s160.velSmooth, 'higher SIM_RES increases explicit viscous smoothing to offset lower grid dissipation');
  assert.equal(s256.curl, s160.curl, 'curl stays resolution-invariant');

  const fluidDef = resolveViscosityTuning({ velFade: 0.985, curl: 28, viscosity: 0.5, simRes: 160 });
  assert.ok(fluidDef.cascadeScale > 0 && fluidDef.cascadeScale <= 0.45);
  const fluidHigh = resolveViscosityTuning({ velFade: 0.985, curl: 28, viscosity: 1, simRes: 160 });
  assert.equal(fluidHigh.cascadeScale, 0);
});

test('wantAdaptiveDyeRes upgrades phone geodesics (dyeOnly) to 512 without raising desktop parent', () => {
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.9, 0.9] }, 'disc', 1, { isPhone: true, dyeOnly: false }), 256);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.9, 0.9] }, 'disc', 1, { isPhone: true, dyeOnly: true }), 512);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E' }, 'plane', 1, { isPhone: true, dyeOnly: false }), 384);
  assert.equal(wantAdaptiveDyeRes({ kind: 'E' }, 'plane', 1, { isPhone: true, dyeOnly: true }), 512);
  assert.equal(wantAdaptiveDyeRes({ kind: 'H', domHalf: [0.5, 0.5] }, 'uhp', 1, { isPhone: false, dyeOnly: true }), 512);
});

test('computeSphereChildPlan handles projdisc (chartId 3) and lambert (chartId 4) with 0.5*Rpx originScale and monotonic zoom framing', async () => {
  const { SPHERE_CHARTS } = await import('../src/sphere-chart.js');
  const makeGs = (chartId, W, H, zoom) => {
    const Rpx = Math.max(10, (0.94 * Math.min(W, H)) / 2) * zoom;
    return { chart: chartId === 3 ? 'projdisc' : 'lambert', chartId, W, H, cx: W / 2, cy: H / 2, Rpx, S: Rpx, originScale: 0.5 * Rpx, ox: 0, oy: 0 };
  };
  for (const chartId of [3, 4]) {
    const name = chartId === 3 ? 'projdisc' : 'lambert';
    const z2 = computeSphereChildPlan(name, { W: 800, H: 800, zoom: 2, Gs: makeGs(chartId, 800, 800, 2) });
    const z4 = computeSphereChildPlan(name, { W: 800, H: 800, zoom: 4, Gs: makeGs(chartId, 800, 800, 4) });
    const z8 = computeSphereChildPlan(name, { W: 800, H: 800, zoom: 8, Gs: makeGs(chartId, 800, 800, 8) });
    assert.ok(Math.abs(z4.originScale - 0.5 * z4.Gs.Rpx) < 1e-9, `${name} originScale is 0.5 * Rpx`);
    assert.ok(z2.wantHalfR > z4.wantHalfR && z4.wantHalfR > z8.wantHalfR, `${name} wantHalfR shrinks monotonically with zoom`);
    if (chartId === 4) {
      // (and it is whole as far as the picture goes, 84 parts in a hundred of the way to its side. Until Thu 31 Dec 2026 it went 4 past the picture, and faded within it)
      const uMax4 = Math.min(0.95, (0.5 * 800) / z4.Gs.Rpx);
      assert.ok(Math.abs(z4.wantHalfR - uMax4 / Math.sqrt(1 - uMax4 * uMax4) / 0.84) < 1e-9, 'lambert child halfR converts disc radius via u/sqrt(1-u^2)');
    }
  }
  if (SPHERE_CHARTS.includes('projdisc') && SPHERE_CHARTS.includes('lambert')) {
    const sDom = { kind: 'S' };
    for (const chart of ['projdisc', 'lambert']) {
      const res = computeViewportPptGrid(sDom, chart, { W: 640, H: 640, dyeRes: 512 });
      assert.ok(Number.isFinite(res.centerPpt) && res.centerPpt > 0, `${chart} centerPpt finite > 0`);
      assert.ok(res.worstPpt >= res.centerPpt - 1e-9 && res.samples.length >= 9, `${chart} samples unit disc`);
    }
  }
});

// "I don't want to have these sharp transitions between qualities while I'm looking at the picture" (7 Dec 2026, 14:31)
test('a moving picture is drawn smaller by its smear alone, and is whole before its shutter closes', () => {
  for (const least of [0.68, 0.75]) {
    for (let px = 0; px <= 2; px += 0.25) assert.equal(movingScale(px, least), 1, `${px} px of smear: the still picture's size`);
    for (const px of [10, 24, 80, 400]) assert.ok(Math.abs(movingScale(px, least) - least) < 1e-12, `${px} px of smear: ${least}`);
    let was = 1, most = 0;
    for (let px = 0; px <= 12; px += 0.25) { const s = movingScale(px, least); assert.ok(s <= was + 1e-12, 'never larger for a longer smear'); most = Math.max(most, was - s); was = s; }
    assert.ok(most < 0.016, `a quarter of a pixel of smear changes the size by ${most.toFixed(4)} at most`);
  }
  assert.equal(movingScale(50, 1), 1, 'no smaller picture asked for');
});

// His iPad under a finger at level 1 lost 16 % of its pictures on the band and 6 % on the disc, where the smear is 100 to
// 800 px long (16 to 23 Dec 2026).
test('under a long smear the moving picture goes on down to its far size, by the smear alone', () => {
  for (const [least, far] of [[0.78, 0.62], [0.68, 0.62], [1, 0.62]]) {
    for (let px = 0; px <= 10; px += 0.25) assert.equal(movingScale(px, least, far), movingScale(px, least), `${px} px of smear: as without it`);
    for (const px of [60, 100, 800]) assert.ok(Math.abs(movingScale(px, least, far) - far) < 1e-12, `${px} px of smear: ${far}`);
    for (const px of [12, 58]) assert.ok(Math.abs(movingScale(px, least, far) - (px < 30 ? least : far)) < 0.003, `${px} px of smear: no corner at either end`);
    // (a picture that glides loses a twentieth of its pace a frame: the size then grows back by no more in a frame than it does
    // under the short smears, which is what stood before)
    let long = 0, short = 0;
    for (let px = 900; px > 0.5; px *= 0.946) {
      const by = movingScale(px * 0.946, least, far) - movingScale(px, least, far);
      assert.ok(by >= -1e-12, `never smaller for a shorter smear (${px.toFixed(1)} px)`);
      if (px > 10 / 0.946) long = Math.max(long, by); else short = Math.max(short, by);
    }
    if (least < 1) assert.ok(long <= short + 1e-3, `a frame of the glide changes the size by ${long.toFixed(4)} at most over 10 px of smear, and by ${short.toFixed(4)} under it`);
  }
  // (where the middle of the picture goes less far, the second part goes by that: a turn about it leaves the size where it was)
  for (const px of [24, 60, 400]) {
    assert.equal(movingScale(px, 0.78, 0.62, 0), movingScale(px, 0.78));
    assert.equal(movingScale(px, 0.78, 0.62, 10), movingScale(px, 0.78));
    assert.equal(movingScale(px, 0.78, 0.62, px / 3), Math.min(movingScale(px, 0.78), movingScale(px / 3, 0.78, 0.62)));
  }
  // (a phone and a desk hand no far size, and one that is no less than the least changes nothing)
  for (const px of [0, 5, 20, 60, 400]) for (const far of [undefined, 1, 0.78]) assert.equal(movingScale(px, 0.78, far), movingScale(px, 0.78));
});

// Thu 24 Dec 2026: the average of the ink's light is brighter than the ink itself where that is thin, and a moving frame's smaller picture, whose
// larger pixels asked for more of it, was up to 13 % too bright.
// Sun 27 Dec 2026: and an ink on a coarser grid asks for less of it. As a zoom ended and the ink went back to 512 texels, the Jets of ∗642 were 13 % darker from one picture to the next: it goes over in a second (fluid-gl-frame.js, weighLight).
test('a smaller picture of a moving frame is told by how many levels its pixels are larger, and one of the window\'s size that they are not; and an ink that has just gone to a coarser grid by how many levels its light has still to go', () => {
  const told = (outW, outH, dye = 1024) => {
    const set = {}, gl = new Proxy({}, { get: () => (name, ...v) => { set[name] = v; } }), u = new Proxy({}, { get: (_, name) => name });
    const frame = { W: 1376, H: 894, wPx: 2237, hPx: 1453, fullW: 2237, lightDye: 1024, cx: 688, cy: 447, Rpx: 420, curDpr: 2237 / 1376, G: chartGeom('disc', 1376, 894) };
    bindHypScreenUniforms({ gl, domCx: 0, domCy: 0, domHx: 1, domHy: 1, DYE_RES: dye }, frame, { meshMode: 0, meshR: 0, meshYMax: 0 }, u, outW, outH);
    return { coarser: set.uCoarser[0], byDpr: Math.log2(frame.curDpr / set.uDpr[0]) };
  };
  assert.equal(told(2237, 1453).coarser, 0, 'at the window\'s size: none, to the last bit');
  for (const by of [0.95, 0.78, 0.62, 0.55]) {
    const t = told(Math.round(2237 * by), Math.round(1453 * by));
    assert.ok(Math.abs(t.coarser - Math.log2(1 / by)) < 1e-3, `${by} of its size: ${t.coarser}`);
    assert.ok(Math.abs(t.coarser - t.byDpr) < 1e-9, `${by} of its size: as many as the level of the ink is reckoned with (uDpr)`);
    assert.ok(Math.abs(told(Math.round(2237 * by), Math.round(1453 * by), 512).coarser - t.coarser + 1) < 1e-9, `${by} of its size, on 512 texels: one level less`);
  }
});

test('n-1206-201950: Pixel 10 UHP child plan covers upper 76% width-to-width and keeps UHP as sharp as disc across 444, 3333, 23i, *642 with/without tc', async () => {
  const { decode } = await import('../src/model.js');
  const { buildFluidDomain, picToDomMatrix, tcSigOf } = await import('../src/fluid-domain.js');
  const { tcSet, tcClear, tcParse } = await import('../src/tc-store.js');
  const views = [
    ['444', 'k=444&chart=uhp&print=jets', null],
    ['444+tc', 'k=444&p=012&c=&chart=uhp&print=jets&tc=c4.1.2_t2.0.1&v=0_0.654638262_0.8242276266_1.7617860545&eye=-2.331_-0.115_1_0.376', 'c4.1.2_t2.0.1'],
    ['3333', 'k=3333&chart=uhp&print=jets', null],
    ['3333+tc', 'k=3333&chart=uhp&print=jets&tc=c2.1.2_t2.0.1', 'c2.1.2_t2.0.1'],
    ['23i', 'k=23i&chart=uhp&print=jets', null],
    ['23i+tc', 'k=23i&chart=uhp&print=jets&tc=c3.1.2_t4.0.3', 'c3.1.2_t4.0.3'],
    ['*642', 'k=*642&chart=uhp&print=jets', null],
    ['*642+tc', 'k=*642&chart=uhp&print=jets&tc=c2.0.1_t3.0.1', 'c2.0.1_t3.0.1'],
  ];
  try {
    for (const [label, q, tc] of views) {
      const m = decode(q);
      if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) }); else tcClear();
      const dom = buildFluidDomain(m);
      const { M } = picToDomMatrix(m, dom);
      for (const [W, H] of [[390, 390], [421, 421]]) {
        const plan = computeHypChildPlan('uhp', { W, H, zoom: 1 });
        assert.ok(plan.wantHalfR >= 0.62, `${label}@${W} expands child halfR to cover sides cleanly (got ${plan.wantHalfR.toFixed(3)})`);
        const grid = computeViewportPptGrid(dom, 'uhp', {
          W, H, dpr: 2, zoom: 1, dyeRes: 512, M,
          hypChild: { active: true, halfR: plan.wantHalfR, dyeRes: 1792, blendWeight: 1, invC: plan.Cinv },
        });
        const reg = regionPpt(grid.samples, W, H);
        assert.ok(grid.worstPpt <= 1.36, `${label}@${W} UHP worstPpt <= 1.36 matching disc (got ${grid.worstPpt.toFixed(2)})`);
        assert.ok(reg.top <= 1.38 && reg.left <= 1.38 && reg.right <= 1.38 && reg.center <= 1.15 && reg.bottom <= 0.25,
          `${label}@${W} regions sharp: ${JSON.stringify(reg)}`);
      }
    }
  } finally {
    tcClear();
  }
});
