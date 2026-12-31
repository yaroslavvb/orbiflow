import test from 'node:test';
import assert from 'node:assert/strict';
import { overlayClipOf, stampPeirceOverlayCurve } from '../src/tc-over.js';
import { CHARTS, CHARTS_MORE, chartGeom } from '../src/chart.js';
import { SPHERE_CHARTS, sphereChartGeom, peirceVisibleTiles, peirceToS2, PEIRCE_K, PEIRCE_TILE } from '../src/sphere-chart.js';
import { EUCLID_CHARTS, euclidChartGeom } from '../src/euclid-chart.js';
import { dot3, unit3, cross3 } from '../src/tc-group.js';

const W = 1280, H = 800;

test('overlayClipOf returns exact clip region across all hyperbolic, spherical, and Euclidean charts', () => {
  for (const chart of [...CHARTS, ...CHARTS_MORE]) {
    const G = chartGeom(chart, W, H, 0, 1.2);
    const clip = overlayClipOf('H', { hypGeom: () => G });
    if (chart === 'uhp' || chart === 'band') {
      assert.equal(clip.type, 'rect', `H/${chart} should clip to rect`);
      assert.ok(clip.w > 0 && clip.h > 0, `H/${chart} rect dims positive`);
    } else {
      assert.equal(clip.type, 'circle', `H/${chart} should clip to disc circle`);
      assert.equal(clip.cx, G.cx, `H/${chart} cx`);
      assert.equal(clip.cy, G.cy, `H/${chart} cy`);
      assert.equal(clip.r, G.Rpx, `H/${chart} radius`);
    }
  }
  // Upright band clips horizontally to [xLeft, xRight]
  const GbandUp = { ...chartGeom('band', 400, 800, 0, 1), upright: true, xLeft: 40, xRight: 360, W: 400, H: 800 };
  assert.deepEqual(overlayClipOf('H', { hypGeom: () => GbandUp }), { type: 'rect', x: 40, y: 0, w: 320, h: 800 });

  for (const chart of SPHERE_CHARTS) {
    const G = sphereChartGeom(chart, W, H, [0, 0], 1);
    const clip = overlayClipOf('S', { sphereGeom: () => G });
    if (chart === 'globe' || chart === 'projdisc' || chart === 'lambert') {
      assert.equal(clip.type, 'circle', `S/${chart} should clip to disc circle`);
      assert.equal(clip.r, G.Rpx, `S/${chart} radius`);
    } else {
      assert.equal(clip.type, 'none', `S/${chart} is unbounded`);
    }
  }

  for (const chart of EUCLID_CHARTS) {
    const G = euclidChartGeom(chart, W, H, { scaleE: 120, subtype: chart === 'ring' ? 'frieze' : 'wallpaper' });
    const clip = overlayClipOf('E', { euclidGeom: () => G });
    if (chart === 'proj' || chart === 'riemann' || chart === 'inverted') {
      assert.equal(clip.type, 'circle', `E/${chart} should clip to disc circle`);
      assert.equal(clip.r, G.Rpx, `E/${chart} radius`);
    } else if (chart === 'inverted') {
      // (the edge of the ball that it is drawn from, which is far outside the pane: it cuts nothing off)
      assert.ok(clip.type === 'circle' && clip.r - Math.hypot(clip.cx - W / 2, clip.cy - H / 2) > 10 * Math.hypot(W, H), 'E/inverted clips nothing in the pane');
    } else {
      assert.equal(clip.type, 'none', `E/${chart} is unbounded`);
    }
  }
});

test('stampPeirceOverlayCurve lifts great circles and mirror walls across all visible Peirce tiles with no cross-tile jumps', () => {
  const G = sphereChartGeom('peirce', W, H, [0.3, -0.2], 0.913);
  const tiles = peirceVisibleTiles(G, 2.4 * PEIRCE_K);
  assert.ok(tiles.length >= 6, `expected multiple visible Peirce tiles, got ${tiles.length}`);

  const normals = [
    unit3([0.35, -0.14, 0.92]),
    unit3([0.81, 0.52, -0.27]),
    unit3([0.0, 0.7071, 0.7071]),
    unit3([1.0, 0.0, 0.0]),
  ];
  for (const n of normals) {
    const u = unit3(Math.abs(n[0]) < 0.9 ? cross3(n, [1, 0, 0]) : cross3(n, [0, 1, 0]));
    const v = cross3(n, u);
    const pts = [];
    for (let k = 0; k < 96; k++) {
      const t = (2 * Math.PI * k) / 96, c = Math.cos(t), s = Math.sin(t);
      pts.push([c * u[0] + s * v[0], c * u[1] + s * v[1], c * u[2] + s * v[2]]);
    }
    const res = stampPeirceOverlayCurve(pts, true, G, tiles, W, H);
    assert.ok(res && res.rows.length >= 3, `expected >= 3 stamped Peirce tile copies, got ${res?.rows?.length}`);
    assert.ok(res.long > 500, `expected long visible arc length, got ${res.long}`);
    // Every consecutive step must be much smaller than one tile width (no wraparound chords)
    let maxStep = 0;
    for (const row of res.rows) for (let i = 1; i < row.length; i++) maxStep = Math.max(maxStep, Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]));
    assert.ok(maxStep < G.S * PEIRCE_TILE * 0.25, `segment jumped across tile: max=${maxStep}, tile=${G.S * PEIRCE_TILE}`);
    assert.ok(res.size > G.S * 0.5, `res.size must be px per spherical radian for copy fade ramp, got ${res.size}`);
    // Spot-check that inverse peirceToS2 maps lifted curve vertices right back onto the great circle <p, n> = 0
    for (const row of res.rows.slice(0, 3)) {
      for (let i = 0; i < row.length; i += Math.max(1, Math.floor(row.length / 8))) {
        const uZ = (row[i][0] - G.cx) / G.S - G.ox;
        const vZ = -(row[i][1] - G.cy) / G.S - G.oy;
        const p = peirceToS2(uZ, vZ);
        assert.ok(Math.abs(dot3(p, n)) < 2e-2, `Peirce vertex off great circle: dot=${dot3(p, n)}`);
      }
    }
  }

  // Mirror wall segment (open geodesic arc)
  const a = unit3([0.2, 0.3, 0.93]), b = unit3([0.7, -0.2, 0.68]);
  const len = Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))), sinL = Math.sin(len);
  const seg = [];
  for (let k = 0; k <= 24; k++) {
    const s = (len * k) / 24;
    seg.push(unit3([
      (Math.sin(len - s) * a[0] + Math.sin(s) * b[0]) / sinL,
      (Math.sin(len - s) * a[1] + Math.sin(s) * b[1]) / sinL,
      (Math.sin(len - s) * a[2] + Math.sin(s) * b[2]) / sinL,
    ]));
  }
  const segRes = stampPeirceOverlayCurve(seg, false, G, tiles, W, H);
  assert.ok(segRes && segRes.rows.length >= 2, 'mirror wall segment stamped across multiple Peirce tiles');
  let segMax = 0;
  for (const row of segRes.rows) for (let i = 1; i < row.length; i++) segMax = Math.max(segMax, Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]));
  assert.ok(segMax < G.S * PEIRCE_TILE * 0.2, `seg max jump too big: ${segMax}`);
  assert.ok(segRes.size > G.S * 0.5, `seg res.size must be px per spherical radian, got ${segRes.size}`);
});
