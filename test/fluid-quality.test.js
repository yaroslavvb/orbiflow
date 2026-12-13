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
  computeBrushNormalization,
  resolveViscosityTuning,
  movingScale,
} from '../src/fluid-quality.js';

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
  assert.equal(wantAdaptiveDyeRes({ kind: 'E', frieze: true }, 'plane', 1, { isPhone: true }), 256);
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
  for (const chart of ['disc', 'uhp', 'klein']) {
    const res = computeViewportPptGrid(hDom, chart, { W: 640, H: 640, dyeRes: 512 });
    assert.ok(Number.isFinite(res.centerPpt) && res.centerPpt > 0, `${chart} centerPpt finite > 0`);
    assert.ok(Number.isFinite(res.worstPpt) && res.worstPpt >= res.centerPpt - 1e-9, `${chart} worstPpt >= centerPpt`);
    assert.ok(res.samples.length >= 9, `${chart} has samples`);
  }
  const uhpRes = computeViewportPptGrid(hDom, 'uhp', { W: 640, H: 640, dyeRes: 512 });
  assert.ok(uhpRes.worstPpt > uhpRes.centerPpt * 1.5, `UHP upper viewport y should magnify worstPpt (${uhpRes.worstPpt.toFixed(2)} vs ${uhpRes.centerPpt.toFixed(2)})`);

  const sDom = { kind: 'S' };
  for (const chart of ['globe', 'stereo', 'peirce']) {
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

  const logpolarRes = computeViewportPptGrid({ kind: 'E', rosette: { rim: 0.9 }, e1: [6.4, 0], e2: [0, 6.4] }, 'logpolar', { W: 640, H: 640, dyeRes: 1024, subtype: 'rosette' });
  assert.ok(logpolarRes.worstPpt > logpolarRes.centerPpt * 1.5, 'rosette logpolar small-r worstPpt >> centerPpt');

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
  assert.equal(wantAdaptiveSimRes({ kind: 'E' }, 'logpolar', { isPhone: false }), 224);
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
  assert.ok(Math.abs(pCenter.wantHalfR - pCornerA.wantHalfR) < 1e-12 && Math.abs(pCenter.wantHalfR - pCornerB.wantHalfR) < 1e-12,
    `Peirce wantHalfR stays pan-invariant across branch corners (${pCenter.wantHalfR}, ${pCornerA.wantHalfR}, ${pCornerB.wantHalfR})`);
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
      const uMax4 = Math.min(0.95, (0.52 * 800) / z4.Gs.Rpx);
      assert.ok(Math.abs(z4.wantHalfR - uMax4 / Math.sqrt(1 - uMax4 * uMax4)) < 1e-9, 'lambert child halfR converts disc radius via u/sqrt(1-u^2)');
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
