import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, project, scaleMax, unproject } from '../src/chart.js';
import { snapHypSpan } from '../src/fluid-hyp-zoom-gl.js';
import { apply, toDisc } from '../src/hyp.js';
import { computeHypChildPlan, discDetailRadius, regionPpt, computeViewportPptGrid } from '../src/fluid-quality.js';
import { hypToUhp, WIN_BAND } from '../src/fluid-hyp-window.js';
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

// The visible rectangle can be a full pane, an edge strip, a curved cap
// in a corner, or empty. The panel can also change its horizontal center.
test('disc and Klein aim at the visible crop across screen sizes, zooms, panels and diagonals', () => {
  for (const { id, viewport: { width: W, height: H } } of pick('all')) {
    for (const chart of ['disc', 'klein']) for (const zoom of [1, 2, 8, 32]) {
      for (const fit of [W, Math.min(W, 1164)]) {
        const r = chartGeom(chart, W, H, 0, 1, fit).Rpx;
        const shift = (zoom - 1) * r;
        for (const [dx, dy] of [[0,0], [1,0], [-1,0], [0,1], [0,-1], [.67,.68], [-.62,-.63]]) {
          const G = chartGeom(chart, W, H, 0, zoom, fit, dx * shift, dy * shift);
          const plan = computeHypChildPlan(chart, { W, H, zoom, G });
          const label = [id, chart, zoom, dx, dy].join('/');
          assert.notEqual(plan.visible, false, label);
          const p = apply(plan.C, [0,0,1]);
          const [x, y] = project(G, p);
          assert.ok(x >= 0 && x <= W && y >= 0 && y <= H, label);
          assert.ok(Math.hypot(...toDisc(apply(plan.Cinv, p))) < 1e-10, label);
          assert.ok(plan.wantHalfR > 0 && plan.wantHalfR <= .92);
          // Keep magnified pixels in the middle inside the unfeathered
          // region. A wide crop can reach the compressed rim even here.
          // The separate pitch check includes that rim in the composite.
          if (zoom >= 8 && dx === -.62) {
            for (const u of [.3, .5, .7]) for (const v of [.3, .5, .7]) {
              const q = unproject(G, W*u, H*v);
              if (!q || scaleMax(G, q.p) < .5 * scaleMax(G, p)) continue;
              if (plan.winMode === 1) {
                const [lu, lv] = hypToUhp(apply(plan.Cinv, q.p));
                assert.ok(Math.abs(lu - plan.winCenter[0]) <= 0.88 * plan.winHalf[0] + 1e-6, label);
                assert.ok(Math.abs(lv - plan.winCenter[1]) <= 0.88 * plan.winHalf[1] + 1e-6, label);
              } else {
                const [a, b] = toDisc(apply(plan.Cinv, q.p));
                assert.ok(Math.max(Math.abs(a), Math.abs(b)) <= .78 * plan.wantHalfR, label);
              }
            }
          }
        }
        // The circle misses the corner although its bounding square intersects.
        const G = chartGeom(chart, W, H, 0, zoom, fit);
        G.cx = G.cy = -.75 * G.Rpx;
        assert.equal(computeHypChildPlan(chart, { W,H,G }).visible, false);
        assert.equal(computeViewportPptGrid(null, chart, { W,H,G }).samples.length, 0);
      }
    }
  }
});

test('3333 refines visible dye in the recorded 32x crop and a wide diagonal crop including the compressed rim', () => {
  const m = decode('k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_2.8528020161_1.4653188662_1.4928847631');
  const d = buildFluidDomain(m);
  const wide = pick('all').find(s => s.id === 'laptop-frame-wide');
  const crops = [
    [1524, 929, 32, -2.0629606, -30.9941748],
    [wide.viewport.width, wide.viewport.height, 8, -.62 * 7, -.63 * 7],
  ];
  for (const chart of ['disc', 'klein']) for (const [W, H, zoom, dx, dy] of crops) {
    const r = chartGeom(chart, W, H, 0, 1, 1164).Rpx;
    const G = chartGeom(chart, W, H, 0, zoom, 1164, dx * r, dy * r);
    const opts = { W, H, G, dpr: 2, zoom, dyeRes: 1024, ...picToDomMatrix(m, d) };
    const plan = computeHypChildPlan(chart, opts);
    const parent = computeViewportPptGrid(d, chart, opts);
    const fine = computeViewportPptGrid(d, chart, { ...opts, hypChild: {
      active: true, invC: plan.Cinv, halfR: snapHypSpan(plan.wantHalfR), dyeRes: 2560,
    } });
    assert.ok(fine.centerPpt < (zoom === 32 ? .35 : .5) * parent.centerPpt);
    assert.ok(fine.worstPpt < .5 * parent.worstPpt);
    assert.ok(fine.samples.every((s,i) => s.ppt <= parent.samples[i].ppt + 1e-8));
  }
});

test('local UHP rectangular child drastically cuts rim ppt on disc and klein while band keeps full feather margin', () => {
  const m = decode('k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_0.0555562001_0.1177146014_1.0640250331');
  const d = buildFluidDomain(m);
  const { viewport: { width: W, height: H }, dpr } = { viewport: { width: 2065, height: 1541 }, dpr: 2 };
  const G = chartGeom('disc', W, H, 0, 32, Math.min(W, 1164), -7.2888948 * chartGeom('disc', W, H, 0, 1, Math.min(W, 1164)).Rpx, -30.2867226 * chartGeom('disc', W, H, 0, 1, Math.min(W, 1164)).Rpx);
  const opts = { W, H, G, dpr, zoom: 32, dyeRes: 1024, simRes: 160, ...picToDomMatrix(m, d) };
  const plan = computeHypChildPlan('disc', opts);
  assert.equal(plan.winMode, 1, 'near-rim disc selects local UHP child');
  assert.equal(plan.feather, 0.04);
  const fine = computeViewportPptGrid(d, 'disc', {
    ...opts,
    hypChild: {
      active: true, mode: 1, invC: plan.Cinv, center: plan.winCenter, half: plan.winHalf,
      halfR: Math.max(...plan.winHalf), dyeRes: 3072, dyeW: 3072, dyeH: 2112, simRes: 192, simW: 192, simH: 128, feather: 0.04,
    },
  });
  assert.ok(fine.centerPpt < 1.8 && fine.worstPpt < 2.2, `expected sharp rim ppt, got center=${fine.centerPpt} worst=${fine.worstPpt}`);

  const Gb = chartGeom('band', 1705, 1082, 0, 32);
  const bp = computeHypChildPlan('band', { W: 1705, H: 1082, G: Gb, zoom: 32 });
  assert.equal(bp.winMode, WIN_BAND, 'the band has a rectangle of its own strip');
  assert.equal(bp.feather, 0.04);
  assert.ok(bp.winHalf[0] > 0 && bp.winHalf[1] > 0);
});
