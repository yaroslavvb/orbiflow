import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enterDeepFromChart, exitDeepToChart, stepDeepZoom,
  deepUnproject, deepProjectInto, deepDistRim, deepPixelScale,
  sl2ToO21, encodeDeepUrlParams, parseDeepUrlParams, DEEP_H_PROJECT_GLSL,
} from '../src/hyp-deep-zoom.js';
import { chartGeom, unproject, projectInto, scaleAt } from '../src/chart.js';
import { apply, inv, mul, ORIGIN } from '../src/hyp.js';
import { carrier } from '../src/chart-carrier.js';
import { frameAt, outFrom } from '../src/clocks.js';

const W = 1200, H = 900;

test('sl2ToO21 matches rot and uhpTranslate on hyperboloid points', () => {
  const th = 0.37;
  const Grot = sl2ToO21(Math.cos(th / 2), Math.sin(th / 2), -Math.sin(th / 2), Math.cos(th / 2));
  const p = [0.4, -0.2, Math.hypot(1, 0.4, -0.2)];
  const a = apply(Grot, p);
  assert.ok(Math.abs(a[0] * a[0] + a[1] * a[1] - a[2] * a[2] + 1) < 1e-12);
  // Check UHP translation u -> u + 1.5
  const Gt = sl2ToO21(1, 1.5, 0, 1);
  const q = apply(Gt, [0.3, 0.4, Math.hypot(1, 0.3, 0.4)]);
  const u0 = 0.3 / (Math.hypot(1, 0.3, 0.4) - 0.4);
  const v0 = 1 / (Math.hypot(1, 0.3, 0.4) - 0.4);
  const u1 = q[0] / (q[2] - q[1]);
  const v1 = 1 / (q[2] - q[1]);
  assert.ok(Math.abs((u1 - u0) - 1.5) < 1e-11, `u1-u0=${u1 - u0}`);
  assert.ok(Math.abs(v1 - v0) < 1e-11, `v1=${v1} v0=${v0}`);
});

test('disc enterDeepFromChart matches standard chartGeom pixel-for-pixel at Z=16 and Z=32', () => {
  for (const z of [16, 32]) {
    const RpxBase = 0.94 * Math.min(W, H) / 2;
    const Rpx = RpxBase * z;
    // Place bottom rim 300px below viewport center, tilted slightly right
    const ang = 0.23;
    const distC = Rpx - 300;
    const panX = -distC * Math.sin(ang) / RpxBase;
    const panY = -distC * Math.cos(ang) / RpxBase;
    const G = chartGeom('disc', W, H, 0, z, W, panX * RpxBase, panY * RpxBase);
    const { deep, T_enter } = enterDeepFromChart(G, W, H, Math.log(z));
    assert.equal(deep.mode, 1);
    const out = [0, 0, 0];
    for (const [sx, sy] of [[600, 450], [300, 300], [900, 350], [600, 700], [200, 620]]) {
      const ref = unproject(G, sx, sy);
      assert.ok(ref, `ref null at ${sx},${sy}`);
      const got = deepUnproject(deep, W, H, sx, sy);
      assert.ok(got, `got null at ${sx},${sy}`);
      const mapped = apply(T_enter, got.p);
      const err = Math.hypot(mapped[0] - ref.p[0], mapped[1] - ref.p[1], mapped[2] - ref.p[2]);
      assert.ok(err < 1e-9 * ref.p[2], `z=${z} (${sx},${sy}) err=${err}`);
      deepProjectInto(deep, W, H, got.p, out);
      assert.ok(Math.hypot(out[0] - sx, out[1] - sy) < 1e-6, `proj (${sx},${sy}) -> (${out[0]},${out[1]})`);
      const kRef = scaleAt(G, ref.p);
      assert.ok(Math.abs(out[2] - kRef) / kRef < 1e-4, `scale ${out[2]} vs ${kRef}`);
      const dr = deepDistRim(deep, W, H, sx, sy);
      const drRef = Math.hypot(sx - G.cx, sy - G.cy) - G.Rpx;
      assert.ok(Math.abs(dr - drRef) < 1e-6, `distRim ${dr} vs ${drRef}`);
    }
    // Check round-trip exitDeepToChart
    const ex = exitDeepToChart(deep, W, H, RpxBase, G.SBase);
    assert.ok(Math.abs(ex.viewOffX - panX) < 1e-9);
    assert.ok(Math.abs(ex.viewOffY - panY) < 1e-9);
    const id = mul(ex.T_exit, T_enter);
    assert.ok(Math.abs(id[0] - 1) < 1e-9 && Math.abs(id[4] - 1) < 1e-9 && Math.abs(id[8] - 1) < 1e-9);
  }
});

test('uhp enterDeepFromChart and stepDeepZoom preserve anchor and stay exact at Z=1e100', () => {
  const z = 100;
  const G = chartGeom('uhp', W, H, 0.3, z, W, 0, 0);
  // Test mode 2 (rim offscreen > 16 * max(W, H)) exact match against chartGeom
  const ent2 = enterDeepFromChart(G, W, H, Math.log(z));
  assert.equal(ent2.deep.mode, 2);
  const ref2 = unproject(G, 600, 450);
  const got2 = deepUnproject(ent2.deep, W, H, 600, 450);
  const mapped2 = apply(ent2.T_enter, got2.p);
  assert.ok(Math.hypot(mapped2[0] - ref2.p[0], mapped2[1] - ref2.p[1], mapped2[2] - ref2.p[2]) < 1e-9 * ref2.p[2]);

  // Test mode 1 (rim in view at h0Px = 300) exact match and Z > 10^97 zoom
  const Gu = { ...G, y0: 0.5 * H + 300 };
  const { deep, T_enter } = enterDeepFromChart(Gu, W, H, Math.log(z));
  assert.equal(deep.mode, 1);
  assert.equal(deep.kap, 0);
  const ref = unproject(Gu, 480, 320);
  const got = deepUnproject(deep, W, H, 480, 320);
  const mapped = apply(T_enter, got.p);
  assert.ok(Math.hypot(mapped[0] - ref.p[0], mapped[1] - ref.p[1], mapped[2] - ref.p[2]) < 1e-9 * ref.p[2]);

  // Step 1,600 wheel notches inward right on the rim (Z ~ 10^97!)
  let d = deep;
  const ax = 480, ay = 0.5 * H + d.h0Px;
  const M_test = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let M = M_test.slice();
  for (let i = 0; i < 1600; i++) {
    const pBefore = deepUnproject(d, W, H, ax, ay - 200);
    const step = stepDeepZoom(d, W, H, 0.14, ax, ay, G.RpxBase, G.SBase);
    d = step.deep;
    M = mul(M, step.S_picToOld);
    assert.ok(Number.isFinite(d.logZ) && Number.isFinite(d.h0Px) && Number.isFinite(d.kap));
    assert.ok(d.h0Px === ay - 0.5 * H || Math.abs(d.h0Px - (ay - 0.5 * H)) < 1e-6);
    if (i < 50) {
      const pAfter = deepUnproject(d, W, H, ax, ay - 200 * Math.exp(0.14));
      const pBack = apply(step.S_picToOld, pAfter.p);
      assert.ok(Math.hypot(pBack[0] - pBefore.p[0], pBack[1] - pBefore.p[1], pBack[2] - pBefore.p[2]) < 1e-9 * pBefore.p[2]);
    }
  }
  assert.ok(d.logZ > 220, `logZ=${d.logZ}`);
  // Ensure pixel projection still finite and sharp
  const testPt = deepUnproject(d, W, H, 600, 450);
  assert.ok(testPt && testPt.p.every(Number.isFinite));
  const out = [0, 0, 0];
  deepProjectInto(d, W, H, testPt.p, out);
  assert.ok(Math.hypot(out[0] - 600, out[1] - 450) < 1e-6);
  void M;
});

test('disc stepDeepZoom stays exact across 2,000 notches on rim (Z > 10^120) with zero NaN/collapse', () => {
  const RpxBase = 0.94 * Math.min(W, H) / 2;
  const G = chartGeom('disc', W, H, 0, 16, W, 0, -(RpxBase * 16 - 300));
  let { deep: d } = enterDeepFromChart(G, W, H, Math.log(16));
  const ax = 680, ay = 0.5 * H + 300;
  // Verify exact invariance on first 10 steps (including off-axis curvature rotation)
  for (let i = 0; i < 10; i++) {
    const pBefore = deepUnproject(d, W, H, 600, 450);
    const step = stepDeepZoom(d, W, H, 0.14, ax, ay, RpxBase, G.SBase);
    // Point at anchor on screen stays mapped to the same hyperboloid point
    const f = Math.exp(0.14);
    const sxNew = ax + f * (600 - ax);
    const syNew = ay + f * (450 - ay);
    const pAfter = deepUnproject(step.deep, W, H, sxNew, syNew);
    const pBack = apply(step.S_picToOld, pAfter.p);
    const err = Math.hypot(pBack[0] - pBefore.p[0], pBack[1] - pBefore.p[1], pBack[2] - pBefore.p[2]);
    assert.ok(err < 1e-7 * pBefore.p[2], `step ${i} err=${err}`);
    d = step.deep;
  }
  // Continue zooming to Z > 10^120 (keeping rim on screen)
  for (let i = 0; i < 2000; i++) {
    const rimY = 0.5 * H + d.h0Px;
    const step = stepDeepZoom(d, W, H, 0.14, 620, rimY, RpxBase, G.SBase);
    d = step.deep;
    assert.ok(step.S_picToOld.every(Number.isFinite));
    assert.ok(Math.abs(step.S_picToOld[8]) < 10, `S_picToOld stayed O(1): ${step.S_picToOld[8]}`);
  }
  assert.ok(d.logZ > 280, `logZ=${d.logZ}`);
  const mid = deepUnproject(d, W, H, 600, 450);
  assert.ok(mid && mid.p.every(Number.isFinite));
  const out = [0, 0, 0];
  deepProjectInto(d, W, H, mid.p, out);
  assert.ok(Math.hypot(out[0] - 600, out[1] - 450) < 1e-6);
  assert.ok(deepPixelScale(d, W, H, 600, 450) > 100);
});

test('interior zoom promotes smoothly from mode 1 -> mode 2 and back without NaN', () => {
  const RpxBase = 0.94 * Math.min(W, H) / 2;
  const G = chartGeom('disc', W, H, 0, 100, W, 0, 0);
  let { deep: d } = enterDeepFromChart(G, W, H, Math.log(100));
  assert.equal(d.mode, 2);
  // Check round-trip
  const pt = deepUnproject(d, W, H, 450, 310);
  const out = [0, 0, 0];
  deepProjectInto(d, W, H, pt.p, out);
  assert.ok(Math.hypot(out[0] - 450, out[1] - 310) < 1e-4, `got ${out[0]},${out[1]}`);
  // Zoom in 100 steps
  for (let i = 0; i < 100; i++) {
    d = stepDeepZoom(d, W, H, 0.14, 600, 450, RpxBase, G.SBase).deep;
  }
  assert.ok(d.logZ > 15 && d.scalePx > 1e6);
  // Zoom back out
  for (let i = 0; i < 100; i++) {
    d = stepDeepZoom(d, W, H, -0.14, 600, 450, RpxBase, G.SBase).deep;
  }
  assert.ok(Math.abs(d.logZ - Math.log(100)) < 1e-9);
});

test('klein (mode 3) and band (mode 4) unproject/project round-trip cleanly', () => {
  const RpxBase = 0.94 * Math.min(W, H) / 2;
  const Gk = chartGeom('klein', W, H, 0, 16, W, 0, -(RpxBase * 16 - 300));
  const dk = enterDeepFromChart(Gk, W, H, Math.log(16)).deep;
  assert.equal(dk.mode, 3);
  const pk = deepUnproject(dk, W, H, 520, 400);
  const ok = [0, 0, 0];
  deepProjectInto(dk, W, H, pk.p, ok);
  assert.ok(Math.hypot(ok[0] - 520, ok[1] - 400) < 1e-3, `klein rt: ${ok[0]},${ok[1]}`);

  const Gb = chartGeom('band', W, H, Math.PI / 2, 100, W, 0, 0);
  const { deep: db } = enterDeepFromChart(Gb, W, H, Math.log(100));
  assert.equal(db.mode, 2); // centered band at z=100 is strictly interior (> 16 * max(W,H))
  const pb = deepUnproject(db, W, H, 650, 420);
  const ob = [0, 0, 0];
  deepProjectInto(db, W, H, pb.p, ob);
  assert.ok(Math.hypot(ob[0] - 650, ob[1] - 420) < 1e-3, `band rt: ${ob[0]},${ob[1]}`);

  // Near-edge band (mode 4)
  const db4 = { mode: 4, chartId: 4, nx: 0, ny: 1, h0Px: 300, kap: 1 / (Gb.SBase * 32), vRefPx: RpxBase, logZ: Math.log(32), logScalePx: Math.log(300), scalePx: 300 };
  const pb4 = deepUnproject(db4, W, H, 680, 420);
  const ob4 = [0, 0, 0];
  deepProjectInto(db4, W, H, pb4.p, ob4);
  assert.ok(Math.hypot(ob4[0] - 680, ob4[1] - 420) < 1e-3, `band4 rt: ${ob4[0]},${ob4[1]}`);
  void ORIGIN; void inv;
});

// (in Klein's disc it was some hundreds of times too small from Fri 18 to Tue 22 Dec 2026: past the zoom of 16 every scroll of the Clocks, every
// dot and every mark was taken for one too small to draw, and the picture was empty)
test('a place has the size in the deep camera that its chart gives it, in all four charts, here and by the shader\'s own words', () => {
  const R = 16 * 0.94 * Math.min(W, H) / 2, was = [0, 0, 0], now = [0, 0, 0], modes = new Set();
  const words = /else if \(dm == 3\) \{([\s\S]*?)\n  \} else \{/.exec(DEEP_H_PROJECT_GLSL)[1].replace(/\bfloat /g, 'let ');
  const byShader = new Function('u', 'v', 'vRef', 'kap', `const { sqrt } = Math; let tx, eps, k; ${words} return [tx, eps, k];`);
  for (const [chart, out] of [['disc', 0], ['disc', R - 300], ['klein', 0], ['klein', 0.6 * R], ['klein', R - 300], ['uhp', 0], ['band', 0]]) {
    const G = chartGeom(chart, W, H, 0, 16, W, 0, -out), { deep } = enterDeepFromChart(G, W, H, Math.log(16));
    modes.add(deep.mode);
    for (const [sx, sy] of [[600, 450], [300, 300], [900, 350], [600, 700], [200, 620]]) {
      const there = unproject(G, sx, sy), p = deepUnproject(deep, W, H, sx, sy).p;
      projectInto(G, there.p, was); deepProjectInto(deep, W, H, p, now);
      assert.ok(Math.abs(now[2] / was[2] - 1) < 1e-6, `${chart}, ${out | 0} px out, at ${sx}, ${sy}: ${now[2]} px to the unit for ${was[2]}`);
      if (deep.mode === 3) { const v = 1 / (p[2] - p[1]), k = byShader(p[0] * v, v, deep.vRefPx, deep.kap)[2]; assert.ok(Math.abs(k / was[2] - 1) < 1e-6, `the shader: ${k} for ${was[2]}`); }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 3, 4]);
});

test('a scroll by the rim of Klein\'s disc goes no farther on the screen, in the deep camera too, than it is said to reach', () => {
  const R = 16 * 0.94 * Math.min(W, H) / 2, one = [1, 0, 0, 0, 1, 0, 0, 0, 1], o = [0, 0, 0, 0], q = [0, 0, 0, 0];
  let nearly = 0;
  for (const out of [0, 0.6 * R, 0.9 * R, R - 300]) {
    const plain = chartGeom('klein', W, H, 0, 16, W, 0, -out), { deep } = enterDeepFromChart(plain, W, H, Math.log(16)), C = carrier({ hypGeom: () => chartGeom('klein', W, H, 0, 16, W, 0, -out, deep) }, 'H');
    for (const [sx, sy] of [[600, 450], [300, 300], [900, 350], [600, 700]]) for (const r of [0.05, 0.2, 0.6]) {
      const p = deepUnproject(deep, W, H, sx, sy).p, fr = frameAt('H', p);
      assert.equal(C.put(one, p, o), 1);
      const reach = C.reach(one, p, r, o[2]);
      for (let k = 0; k < 24; k++) {
        if (C.put(one, outFrom('H', p, fr, r * Math.cos(k * Math.PI / 12), r * Math.sin(k * Math.PI / 12)), q) !== 1) continue;
        const goes = Math.hypot(q[0] - o[0], q[1] - o[1]);
        // (towards the middle it grows by more than e^r: only the way out and across is told of here, as in clocks.test.js)
        if (Math.hypot(q[0] - W / 2, q[1] + out - H / 2) > Math.hypot(o[0] - W / 2, o[1] + out - H / 2) + 1e-6) { assert.ok(goes <= reach * (1 + 1e-6), `${out | 0} px out, reach ${r}: ${goes} px, said ${reach}`); nearly = Math.max(nearly, goes / reach); }
      }
    }
  }
  assert.ok(nearly > 0.8, `no more than it may: ${nearly}`);
});

test('URL encodeDeepUrlParams / parseDeepUrlParams round-trip at Z = 10^100', () => {
  const d = { mode: 1, chartId: 0, nx: 0, ny: 1, h0Px: 380, kap: 0, vRefPx: 423, logZ: 230.258509, logScalePx: Math.log(380), scalePx: 380 };
  const parts = encodeDeepUrlParams(d, [1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 2], 423);
  const parsed = parseDeepUrlParams(new URLSearchParams(parts.join('&')));
  assert.ok(Math.abs(parsed.logZ - 230.258509) < 1e-5);
  assert.ok(Math.abs(parsed.dr * 423 - 380) < 1e-3);
  assert.deepEqual(parsed.dp, [1, 0, 2]);
});
