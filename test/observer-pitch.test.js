import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, unproject } from '../src/chart.js';
import { snapHypSpan } from '../src/fluid-hyp-zoom-gl.js';
import { apply, toDisc } from '../src/hyp.js';
import { computeHypChildPlan, discDetailRadius, regionPpt, computeViewportPptGrid } from '../src/fluid-quality.js';
import { decode } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcSet, tcParse } from '../src/tc-store.js';
import { pick } from '../tools/lib/devices.mjs';

test('screen regions retain local peaks, excluding offscreen samples and gaps', () => {
  const grid = [[1,1,3],[2,51,1],[91,50,4],[40,91,2],[44,47,5],[50,50,1],[101,40,90],[1,0,Infinity]];
  const samples = grid.map(([sx, sy, ppt]) => ({ sx, sy, ppt }));
  assert.deepEqual(regionPpt(samples, 100, 100), { top: 3, left: 3, right: 4, bottom: 2, center: 5 });
  assert.equal(regionPpt([], 100, 100).center, 0);
});

test('23x twelve-copy disc center and top half-plane are coarser than the bottom', t => {
  const m = decode('k=23x&p=01a&c=2.4_0_1_x0&print=jets&tc=c3.1.2_t4.0.3&v=0_1.6312854294_0.3283567691_1.783246655_f&dec=0');
  tcSet({ ...tcParse('c3.1.2_t4.0.3'), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  tcClear();
  assert.equal(d.tc.N, 12);
  const { viewport: { width: W, height: H }, dpr } = pick('laptop')[0];
  const opts = { W, H, dpr, dyeRes: 1024, ...picToDomMatrix(m, d) };
  for (const chart of ['disc', 'uhp']) {
    const { samples } = computeViewportPptGrid(d, chart, opts);
    const r = regionPpt(samples, W, H);
    t.diagnostic(chart + ' ' + JSON.stringify(r));
    if (chart === 'disc') assert.ok(r.center > 2 && r.center > r.bottom);
    else assert.ok(r.top > 2 * r.bottom);
  }
});

test('a tight upper half-plane window keeps the whole screen inside the fine grid', () => {
  for (const { id, viewport: { width: W, height: H } } of pick('all')) {
    let tight = 0;
    for (const zoom of [1, 8, 16, 32]) {
      const G = chartGeom('uhp', W, H, .823, zoom);
      const plan = computeHypChildPlan('uhp', { W, H, zoom, G });
      if (!plan.fullViewport) continue;
      assert.ok(zoom > 1);
      tight++;
      const span = snapHypSpan(plan.wantHalfR);
      for (let i = 0; i <= 8; ++i) for (let j = 0; j <= 8; ++j) {
        const { p } = unproject(G, W * i / 8, H * j / 8);
        const [u, v] = toDisc(apply(plan.Cinv, p));
        assert.ok(Math.max(Math.abs(u), Math.abs(v)) <= .79 * span + 1e-10, id + ' at ' + zoom);
      }
    }
    assert.ok(tight >= 2, id);
  }
});

test('disc detail covers the middle at every screen size and tightens at high density', () => {
  for (const { id, viewport: { width: W, height: H }, dpr } of pick('all')) {
    const G = chartGeom('disc', W, H);
    const radius = discDetailRadius(G, dpr, 1280);
    assert.ok(radius >= .61 && radius <= .92);
    if (id === 'laptop') {
      const pitch = 2 * G.Rpx * dpr * snapHypSpan(radius) / 1280;
      assert.ok(pitch <= 1.1, 'disc center backing pixels per fine dye sample: ' + pitch);
    }
  }
});

// Sweep the two circular charts, the four edges and the real wheel
// endpoint. A nonempty crop must not report a fictitious central patch.
test('deep wheel crops sample the visible pixels, including the outermost band', () => {
  const m = decode('k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_2.8528020161_1.4653188662_1.4928847631');
  const d = buildFluidDomain(m);
  const screens = [{ viewport: { width: 1524, height: 929 }, dpr: 2 }, ...pick('all')];
  for (const { viewport: { width: W, height: H }, dpr } of screens) {
    for (const chart of ['disc', 'klein']) {
      for (const [px, py] of [[-2.0629606, -30.9941748], [0, 31], [31, 0], [-31, 0]]) {
        const fit = Math.min(W, 1164);
        const r = chartGeom(chart, W, H, 0, 1, fit).Rpx;
        const G = chartGeom(chart, W, H, 0, 32, fit, px * r, py * r);
        const opts = { W, H, G, dpr, zoom: 32, dyeRes: 1024, ...picToDomMatrix(m, d) };
        const parent = computeViewportPptGrid(d, chart, opts);
        const grid = computeViewportPptGrid(d, chart, { ...opts, hypChild: {
          active: true, halfR: chart === 'disc' ? 1/16 : 1/32, dyeRes: 2560,
        } });
        assert.deepEqual(grid, parent);
        assert.ok(grid.samples.length >= 5 && grid.centerPpt > 0, [W, H, chart, px, py]);
        for (const {sx, sy, ppt} of grid.samples) {
          assert.ok(sx >= 0 && sx <= W && sy >= 0 && sy <= H && ppt > 0 && Number.isFinite(ppt));
          assert.ok(Math.hypot(sx - G.cx, sy - G.cy) < G.Rpx);
        }
        if (W === 1524 && px === -2.0629606) {
          assert.ok(Object.values(regionPpt(grid.samples, W, H)).every(n => n > 0));
          assert.ok(grid.samples.some(s => Math.hypot(s.sx - G.cx, s.sy - G.cy) > .97 * G.Rpx));
        }
      }
      const G = chartGeom(chart, W, H, 0, 2, W, -5 * W, 0);
      assert.deepEqual(computeViewportPptGrid(d, chart, { W, H, G }), { centerPpt: 0, worstPpt: 0, samples: [] });
    }
  }
});
