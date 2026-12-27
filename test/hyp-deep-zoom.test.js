import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enterDeepFromChart, exitDeepToChart, stepDeepZoom, deepMiddle,
  deepUnproject, deepProjectInto, deepDistRim, deepPixelScale,
  sl2ToO21, encodeDeepUrlParams, parseDeepUrlParams, DEEP_H_PROJECT_GLSL,
  bindDeepUniforms, deepMotionTold, deepOfLink, deepRise, deepStood, deepIdeal, deepLine, deepSight, deepStepPx, layDeepSide, pointAlong, runIn, stretchBetween, LINES_FADE, LINES_FADE_KLEIN,
} from '../src/hyp-deep-zoom.js';
import { chartGeom, unproject, project, projectIdeal, projectInto, scaleAt, markAngleChart } from '../src/chart.js';
import { apply, fromOrigin, inv, mul, rot, tx, ORIGIN } from '../src/hyp.js';
import { cuspInward, screenScaleAt } from '../src/marks.js';
import { carrier } from '../src/chart-carrier.js';
import { frameAt, outFrom } from '../src/clocks.js';
import { CONE_FS } from '../src/chain-gl-shaders.js';
import { glsl } from './_glsl-lines.js';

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

// From Fri 18 to Tue 22 Dec 2026 the deep camera was a zoom about the pointer only near the rim of the Poincare disc. Where it
// changed from its frame on the rim to the one in the middle of the picture, some 50 to 300 times in, the picture turned
// by the angle at which the rim lay, up to half a turn; each notch in Klein's disc slid it by 10 px, and in the band by hundreds.
test('each step of the deep camera is a zoom about the pointer: in every chart, near the rim and far inside, in and out', () => {
  for (const [w, h] of [[W, H], [H, W]]) for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const [fx, fy] of [[0, 0], [0.4, 0], [0, 0.5], [-0.5, -0.4], [0.7, 0.55]]) {
    if (/uhp|band/.test(chart) && (fx || fy)) continue;                    // (they have no offset)
    const RpxBase = 0.94 * Math.min(w, h) / 2, G = chartGeom(chart, w, h, 0, 16, w, -16 * fx * RpxBase, -16 * fy * RpxBase), ax = 0.35 * w, ay = 0.3 * h;
    let { deep: d, T_enter } = enterDeepFromChart(G, w, h, Math.log(16));
    for (const [sx, sy] of [[0.5, 0.5], [0.3, 0.3], [0.8, 0.6]]) {
      const g = unproject(G, sx * w, sy * h), l = deepUnproject(d, w, h, sx * w, sy * h);
      if (g) assert.ok(Math.hypot(...apply(T_enter, l.p).map((v, i) => v - g.p[i])) < 1e-9 * g.p[2], `${chart} ${w}x${h}: the camera goes in at another place`);
    }
    const modes = new Set([d.mode]);
    for (let i = 0; i < 119; i++) {
      const by = i < 60 ? 0.1 : -0.1, f = Math.exp(by), st = stepDeepZoom(d, w, h, by, ax, ay, RpxBase, G.SBase), back = inv(st.S_picToOld), s = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [60, 0], [0, -60], [150, 100], [-120, 90]]) {
        // (the place under the pointer itself stays, whichever camera it is. The camera inside draws the plane alike round the middle
        // of the picture alone, and Klein's disc, which is no conformal chart, as one that is: so the rest moves as it takes over)
        const tol = !dx && !dy ? 0.01 : st.deep.mode !== d.mode ? (chart === 'klein' ? 250 : 3) : d.mode === 2 ? 0.5 : 0.01;
        const p = deepUnproject(d, w, h, ax + dx, ay + dy);
        if (!p) continue;
        deepProjectInto(st.deep, w, h, apply(back, p.p), s);
        assert.ok(Math.hypot(s[0] - ax - f * dx, s[1] - ay - f * dy) < tol, `${chart} ${w}x${h} from ${fx},${fy} at ${Math.exp(st.deep.logZ).toFixed(0)} times, mode ${d.mode} to ${st.deep.mode}: what stood ${dx},${dy} px off the pointer went to ${(s[0] - ax).toFixed(1)},${(s[1] - ay).toFixed(1)}`);
      }
      d = st.deep; modes.add(d.mode);
    }
    assert.equal(modes.size, 2, `${chart}: both of its cameras were tried`);
  }
});

// And another chart chosen out of it opened on another place: its lengths, which are of the deep zoom, were set against a
// radius of sixteen times. Deep inside Klein's disc the place fell outside the plane, the picture was numbers near
// 1e150, and the tab stood still for ten seconds a step.
test('another chart opens on the place in the middle of a deep picture, upright and as large as it was, from every chart at every depth', () => {
  const RpxBase = 0.94 * Math.min(W, H) / 2, J = [1, 1, -1], form = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
  const seen = new Set();
  for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const from of [0, 0.5, 0.93, 0.999]) for (const [ax, ay] of [[600, 450], [900, 260], [330, 700], [600, 40], [600, 880]]) {
    const off = /uhp|band/.test(chart) ? 0 : -16 * from * RpxBase, G = chartGeom(chart, W, H, chart === 'uhp' ? 0.3 : 0, 16, W, 0.6 * off, 0.8 * off);
    let d = enterDeepFromChart(G, W, H, Math.log(16)).deep;
    const onIt = !!deepUnproject(d, W, H, ax, ay);                          // (else the pointer is beyond the rim, and the zoom leaves the plane behind)
    for (const to of [20, 420, 1e6, 1e30, 1e200, 1e300]) {
      while (Math.log(to) - d.logZ > 1e-9) d = stepDeepZoom(d, W, H, Math.min(1, Math.log(to) - d.logZ), ax, ay, RpxBase, G.SBase).deep;
      const { T, scale } = deepMiddle(d, W, H), at = `${chart} from ${from} about ${ax},${ay} at ${to} (mode ${d.mode})`, col = [0, 1, 2].map((i) => [T[i], T[i + 3], T[i + 6]]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(form(col[i], col[j]) - (i === j ? J[i] : 0)) < 1e-9 * T[8] * T[8], `${at}: no motion of the plane`);
      if (!onIt) continue;
      seen.add(chart + d.mode);
      // (the middle of the picture, or the nearest place inside of the rim by a tenth of it)
      const back = d.mode === 2 ? 0 : Math.max(0, 0.1 * H - d.h0Px), mx = W / 2 - back * d.nx, my = H / 2 - back * d.ny;
      const stood = deepUnproject(d, W, H, mx, my), now = apply(T, ORIGIN);
      assert.ok(stood && Math.hypot(...now.map((v, i) => v - stood.p[i])) < 1e-8 * now[2], `${at}: another place in the middle`);
      // ten px from the rim, and ten along it: that way in the new chart too, and as far where the chart is conformal (Klein's
      // disc is not, but keeps these two ways)
      for (const [dx, dy] of [[-10 * d.nx, -10 * d.ny], [10 * d.ny, -10 * d.nx]]) {
        const p = apply(inv(T), deepUnproject(d, W, H, mx + dx, my + dy).p), k = chart === 'klein' ? Math.hypot(p[0], p[1]) : 10 / scale;
        assert.ok(Math.hypot(p[0] - (k * dx) / 10, p[1] + (k * dy) / 10) < 0.1 * k, `${at}: ${dx.toFixed(1)},${dy.toFixed(1)} px off it stands (${p[0] / k}, ${p[1] / k})`);
      }
    }
  }
  for (const s of ['disc1', 'disc2', 'klein3', 'klein2', 'band2', 'uhp1', 'uhp2']) assert.ok(seen.has(s), `${s} was tried (${[...seen]})`);
});

test('zoomed out of a deep picture that a hand has slid or an address opened, the place under the pointer stays under it, beside the card too', () => {
  // (fitW: the picture is as wide as this beside the card, which lies over it, and the disc stands in the middle of that)
  for (const fitW of [W, 0.7 * W]) for (const chart of ['disc', 'klein', 'uhp']) for (const from of [0, 0.5, 0.95]) {
    const z0 = 17, z1 = 15, geo = (z, x, y) => chartGeom(chart, W, H, 0, z, fitW, x, y), { RpxBase } = geo(z0, 0, 0), off = chart === 'uhp' ? 0 : -from * RpxBase;
    const G = geo(z0, z0 * off * 0.6, z0 * off * 0.8), { deep } = enterDeepFromChart(G, W, H, Math.log(z0));
    const [ax, ay] = [500, 380], was = deepUnproject(deep, W, H, ax, ay);
    const { deep: at, S_picToOld } = stepDeepZoom(deep, W, H, Math.log(z1 / z0), ax, ay, RpxBase, G.SBase), out = exitDeepToChart(at, W, H, RpxBase, G.SBase, fitW);
    const p = apply(inv(mul(S_picToOld, out.T_exit)), was.p), s = [0, 0, 0];
    projectInto(geo(out.zoom, out.viewOffX * RpxBase, out.viewOffY * RpxBase), p, s);
    assert.ok(Math.hypot(s[0] - ax, s[1] - ay) < 1e-3, `${chart} from ${from}, ${fitW} px wide: the place under the pointer went to ${s}`);
    assert.ok(Math.abs(out.zoom - z1) < 1, `${chart}: at ${out.zoom} times`);
  }
});

// ---- The marks past 16 times. They were laid by the plain chart's numbers, or not at all: every mirror, cut line and arrow of a hyperbolic picture went as the zoom passed 16, a corner's mark was turned by up to 21
// degrees in the disc and 61 in Klein's, and a drag of 12 px was told as one of 7,000 (the pass over the page of 24 and 25 Dec 2026, Hub #570).
/** The camera of each chart as it is at 16 times, by the rim and in the middle of the disc and of Klein's: { G: the plain chart's geometry, D: the camera's, d, T: what takes its points to the chart's }. */
const SEAMS = [['disc', 0], ['disc', 0.5], ['disc', 'rim'], ['klein', 0], ['klein', 0.6], ['klein', 'rim'], ['uhp', 0], ['uhp', 0, 0.7], ['band', 0]].map(([chart, out, ang = 0]) => {
  const R = (16 * 0.94 * Math.min(W, H)) / 2, off = out === 'rim' ? R - 0.2 * Math.min(W, H) : out * R, geo = (d) => chartGeom(chart, W, H, ang, 16, W, d ? 0 : -off * Math.cos(0.7), d ? 0 : off * Math.sin(0.7), d);
  const G = geo(null), { deep: d, T_enter: T } = enterDeepFromChart(G, W, H, Math.log(16));
  return { chart, ang, G, D: geo(d), d, T, back: inv(T), name: `${chart} ${out}${ang ? ' turned' : ''}, camera ${d.mode}` };
});
/** Numbers from 0 to 1, the same ones at each run. */
const numbers = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

test('at 16 times a cusp\'s dot, a mark\'s turn and the px of a place are in the deep camera what the chart has, in all four', () => {
  const rnd = numbers(3); let cusps = 0, marks = 0;
  for (const { chart, ang, G, D, d, back, name } of SEAMS) for (let i = 0; i < 160; i++) {
    const [x, y] = [rnd() * W, rnd() * H], at = unproject(G, x, y); if (!at) continue;
    const T = mul(fromOrigin(at.p), rot(2 * Math.PI * rnd())), here = apply(back, at.p), turned = markAngleChart(chart, ang, T, null, at.p, false) - markAngleChart(chart, ang, mul(back, T), null, here, false, d);
    assert.ok(Math.abs(Math.sin(turned / 2)) < 1e-6, `${name}: a mark at ${x | 0}, ${y | 0} is turned by ${(57.3 * turned).toFixed(2)} degrees`); marks++;
    assert.ok(Math.abs(screenScaleAt('H', D, x, y) / screenScaleAt('H', G, x, y) - 1) < 1e-6, `${name}: the px of a unit at a place of the screen`);
    // (a cusp that a line through the place runs out to, its horocycle a good way off)
    const [a, b] = apply(T, [1, 0, 1]).map((v) => v * Math.exp(1 + 4 * rnd())), X = [a, b, Math.hypot(a, b)], A = projectIdeal(G, X), B = projectIdeal(D, apply(back, X));
    if (A.atInf || !(Math.hypot(A.x - W / 2, A.y - H / 2) < 3 * W)) continue;
    const ia = cuspInward(G, A, G.cx, G.cy, [0, 0]), ib = cuspInward(D, B, D.cx, D.cy, [0, 0]); cusps++;
    assert.ok(Math.hypot(A.x - B.x, A.y - B.y) < 1e-3 && Math.abs(B.rad / A.rad - 1) < 1e-6 && Math.hypot(ia[0] - ib[0], ia[1] - ib[1]) < 1e-6, `${name}: a cusp at ${A.x.toFixed(1)}, ${A.y.toFixed(1)} is at ${B.x.toFixed(1)}, ${B.y.toFixed(1)}`);
  }
  assert.ok(cusps > 100 && marks > 900, `${cusps} cusps and ${marks} marks`);
  // (and the half-plane's own point at infinity, by how high its horocycle lies)
  const { G, D, back } = SEAMS[6], X = [0, 1, 1].map((v) => 3 * v), A = projectIdeal(G, X), B = projectIdeal(D, apply(back, X));
  assert.ok(A.atInf && B.atInf && Math.abs(A.y - B.y) < 1e-6, `the corner at infinity: ${A.y} and ${B.y}`);
});

test('past 16 times a line is laid within a tenth of a px of where it runs, from one side of the window to the other, at every depth', () => {
  const rnd = numbers(11), q = [0, 0, 0], p = [0, 0, 0]; let laid = 0, passed = 0;
  for (const { G, d: d0, name } of SEAMS) for (const z of [16, 25, 60, 2000, 1e9]) {
    let d = d0; while (Math.log(z) - d.logZ > 1e-9) d = stepDeepZoom(d, W, H, Math.min(0.5, Math.log(z) - d.logZ), W / 2 + 3, H / 2 + 2, G.RpxBase, G.SBase).deep;
    const sight = deepSight(d, W, H), klein = d.mode === 3, end = d.mode === 2 ? Infinity : (klein ? LINES_FADE_KLEIN : LINES_FADE)[0], at = `${name} at ${z} times (${d.mode})`;
    for (let i = 0; i < 24; i++) {
      // (a line through a place of the window or near it, any way)
      const u = deepUnproject(d, W, H, (1.2 * rnd() - 0.1) * W, (1.2 * rnd() - 0.1) * H); if (!u) continue;
      const M = mul(fromOrigin(u.p), rot(2 * Math.PI * rnd())), n = [M[1], M[4], M[7]], run = runIn(sight, ...n), places = deepLine(d, W, H, n, sight);
      const off = (x, y) => { const v = deepUnproject(d, W, H, x, y); return v ? Math.abs(n[0] * v.p[0] + n[1] * v.p[1] - n[2] * v.p[2]) * deepPixelScale(d, W, H, x, y) : 0; };
      if (!places.length) { passed++; } else laid++;
      for (let k = 1; k < places.length; k++) { const [a, b] = [places[k - 1], places[k]]; if (![a, b].every(([x, y]) => x > -40 && y > -40 && x < W + 40 && y < H + 40) || deepDistRim(d, W, H, ...a) > -2 || deepDistRim(d, W, H, ...b) > -2) continue; assert.ok(off((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 0.25, `${at}: a piece from ${a.map((v) => v.toFixed(1))} to ${b.map((v) => v.toFixed(1))} lies ${off((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).toFixed(2)} px off its line`); }
      // every place of it that the window shows lies in what is laid (by the rim: as far as the lines go)
      const own = Math.asinh((n[1] * u.p[0] - n[0] * u.p[1]) / Math.hypot(n[0], n[1])), unit = 1 / deepPixelScale(d, W, H, W / 2, H / 2);
      for (let k = -400; k <= 400; k++) {
        const s = own + (d.mode === 2 ? k * 6 * unit : k * 0.02); deepProjectInto(d, W, H, pointAlong(n, s, p), q);
        if (!(q[0] > 0 && q[1] > 0 && q[0] < W && q[1] < H) || p[2] - p[1] > end) continue;
        assert.ok(run && s >= run[0] - 1e-9 && s <= run[1] + 1e-9, `${at}: the place ${q[0].toFixed(1)}, ${q[1].toFixed(1)} of a line is not laid`);
      }
      // … and of a stretch of it as much, whichever of its ends is told first
      if (!run) continue;
      const [s0, s1] = [run[0] + 0.3 * (run[1] - run[0]), run[0] + 0.7 * (run[1] - run[0])], a = pointAlong(n, s0, []), b = pointAlong(n, s1, []);
      for (const [from, to] of [[a, b], [b, a]]) { const got = stretchBetween(sight, from, to), same = got && got.n[0] * n[0] + got.n[1] * n[1] > 0, told = got && (same ? [got.s0, got.s1] : [-got.s1, -got.s0]); assert.ok(got && Math.abs(told[0] - s0) + Math.abs(told[1] - s1) < 1e-6 * (1 + s1 - s0) + 1e-9 / unit, `${at}: a stretch from ${s0} to ${s1} is told as ${told}`); }
    }
  }
  assert.ok(laid > 500, `${laid} lines laid, ${passed} passed by`);
});

test('past 16 times a step of the hand is told as long as it is on the screen, at every depth', () => {
  for (const { G, d: d0, T, back, name } of SEAMS) for (const z of [16, 30, 1000, 1e6]) {
    let d = d0; while (Math.log(z) - d.logZ > 1e-9) d = stepDeepZoom(d, W, H, Math.min(0.5, Math.log(z) - d.logZ), W / 2 + 3, H / 2 + 2, G.RpxBase, G.SBase).deep;
    const from = deepUnproject(d, W, H, W / 2, H / 2), to = deepUnproject(d, W, H, W / 2 + 9, H / 2 - 5); if (!from || !to) continue;
    // (the slide along the line through the two)
    const F = fromOrigin(from.p), v = apply(inv(F), to.p), R = rot(Math.atan2(v[1], v[0])), S = [F, R, tx(Math.asinh(Math.hypot(v[0], v[1]))), inv(R), inv(F)].reduce(mul), way = deepStepPx(d, W, H, S), at = `${name} at ${z} times (${d.mode})`;
    assert.ok(Math.hypot(way.dx - 9, way.dy + 5) < 0.05, `${at}: a step of 9, -5 px is told as ${way.dx.toFixed(2)}, ${way.dy.toFixed(2)}`);
    // (and the longest way of the window's places: by the plain chart's own numbers, where that can tell them)
    let far = 0; const P = mul(T, mul(S, back)); if (z === 16) for (const x of [0, W / 2, W]) for (const y of [0, H / 2, H]) { const at = unproject(G, x, y), q = at && project(G, apply(P, at.p)); if (q) far = Math.max(far, Math.hypot(q[0] - x, q[1] - y)); }
    assert.ok(way.far >= Math.hypot(9, 5) - 0.05 && (z === 16 ? Math.abs(way.far - far) < 0.05 : way.far < 90), `${at}: the longest way is told as ${way.far.toFixed(1)} px, and is ${far.toFixed(1)}`);
  }
});

test('a zoom about the very middle of the disc and of Klein\'s leaves the camera\'s frame beside the picture', () => {
  // (from there every way to the rim is as long, and what rounding leaves of the pointer's own way has any direction: the frame went right round to the other side, seven units in one step, and on 15 of the catalogue's
  // surfaces no tile was found from there. The picture was empty, its print and its marks: 2∗32 at 16.5 times)
  for (const [w, h] of [[640, 560], [1376, 894], [443, 771], [W, H]]) for (const chart of ['disc', 'klein']) for (const by of [0.02, 0.037, 0.17, 0.4]) {
    const G = chartGeom(chart, w, h, 0, 16, w, 0, 0), s = [0, 0, 0]; let { deep: d } = enterDeepFromChart(G, w, h, Math.log(16)), p = deepUnproject(d, w, h, w / 2 + 40, h / 2 - 20).p, f = 1;
    for (let i = 0; i < 5; i++) {
      const st = stepDeepZoom(d, w, h, by, w / 2, h / 2, G.RpxBase, G.SBase), far = Math.acosh(Math.max(1, st.S_picToOld[8]));
      assert.ok(far < 0.5 + 2 * by || st.deep.mode !== d.mode, `${chart} ${w} by ${h}, step ${i} of ${by}: the frame went ${far.toFixed(1)}`);
      p = apply(inv(st.S_picToOld), p); d = st.deep; f *= Math.exp(by);
    }
    deepProjectInto(d, w, h, p, s);
    assert.ok(Math.hypot(s[0] - w / 2 - 40 * f, s[1] - h / 2 + 20 * f) < 0.5, `${chart} ${w} by ${h}, steps of ${by}: what stood 40, -20 px off the middle stands ${(s[0] - w / 2).toFixed(1)}, ${(s[1] - h / 2).toFixed(1)} off it, for ${(40 * f).toFixed(1)}, ${(-20 * f).toFixed(1)}`);
  }
});

test('the plane\'s side of the rim, which every mark is cut to, holds the window however far away the rim is', () => {
  for (const { d, name } of SEAMS) for (const h0Px of [-0.3 * H, 0, 0.3 * H, 3 * W, d.h0Px]) {
    if (d.mode === 2 || h0Px > 20 * W) continue;
    const row = [], one = { ...d, h0Px }; layDeepSide({ moveTo: (x, y) => row.push([x, y]), lineTo: (x, y) => row.push([x, y]), closePath() {} }, one, W, H);
    const holds = (x, y) => { let odd = false; for (let i = 0, j = row.length - 1; i < row.length; j = i++) { const [xi, yi] = row[i], [xj, yj] = row[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd; } return odd; };
    for (let i = 0.5; i < 9; i++) for (let j = 0.5; j < 7; j++) { const [x, y] = [(W * i) / 9, (H * j) / 7], out = deepDistRim(one, W, H, x, y); if (Math.abs(out) > 3) assert.equal(holds(x, y), out < 0, `${name}, the rim ${h0Px | 0} px off: the place ${x | 0}, ${y | 0}, ${out.toFixed(0)} px beyond it`); }
  }
});

// (An address tells the view by the rim from the pane's radius over it. The camera's frame stood there too until Sun 27 Dec 2026, and stands as high as the picture's middle since)
test('the camera that an address tells and the one that the page stands it as show one picture, in every chart, and the marks fade over the same px by the rim', () => {
  const R = 0.47 * H, out = [0, 0, 0]; let moved = 0;
  for (const [chart, unit] of [[0, R], [2, R], [4, H / Math.PI], [1, R]]) for (const z of [17, 40]) for (const dr of [-0.2, 0.3, 1.1, 2.5, 0.8 * z]) for (const da of [0, 0.9, -2.4]) {
    const told = deepOfLink({ logZ: Math.log(z), dr, da: chart === 1 ? 0 : chart === 4 ? Math.PI * (da > 0) : da, ls: null }, chart, R, unit), deep = deepStood(told), S = deepRise(told, deep), at = `chart ${chart}, ${z} times, the rim ${dr} radii away, ${da}`;
    if (dr > 1.05) { moved++; assert.ok(deep.vRefPx > told.vRefPx, `${at}: it stands higher`); } else if (dr < 1 / (1 + 1 / z)) assert.equal(deep.vRefPx, told.vRefPx, at);
    for (const [x, y] of [[600, 450], [150, 120], [1100, 300], [700, 870]]) {
      const p = deepUnproject(deep, W, H, x, y), q = deepUnproject(told, W, H, x, y); if (!p || !q) continue;
      const was = apply(S, p.p); q.p.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 1e-9 * q.p[2], `${at}: ${x}, ${y} is another place`));
      deepProjectInto(deep, W, H, p.p, out); assert.ok(Math.hypot(out[0] - x, out[1] - y) < 1e-6, `${at}: ${x}, ${y} is shown at ${out}`);
    }
    // (where no line is drawn any more, px from the rim)
    const ends = [told, deep].map((d) => { const { end } = deepSight(d, W, H), low = 1 / end; deepProjectInto(d, W, H, [0, (low * low - 1) / (2 * low), (low * low + 1) / (2 * low)], out); return -deepDistRim(d, W, H, out[0], out[1]); });
    assert.ok(Math.abs(ends[1] / ends[0] - 1)  < 1e-6 && ends[0] > 0.3, `${at}: the lines end ${ends.map((v) => v.toFixed(1))} px from the rim`);
  }
  assert.equal(moved, 72);
});

test('the marks go out over the same px by the rim, by the shader\'s own words, however high the camera\'s frame stands', () => {
  const R = 0.47 * H, sent = []; let out = 0;
  for (const chart of [0, 2, 4]) for (const dr of [1.2, 2, 4]) {
    const told = deepOfLink({ logZ: Math.log(20), dr, da: 0, ls: null }, chart, R, chart === 4 ? H / Math.PI : R), deep = deepStood(told);
    const lit = [told, deep].map((d) => {
      const u = {}, gl = { uniform4f: (name, ...v) => { u[name] = v; } }; bindDeepUniforms(gl, { uDeepAxis: 'uDeepAxis', uDeepRim: 'uDeepRim' }, { deep: d }); sent.push(u.uDeepAxis[3]);
      const f = glsl(CONE_FS, { ...u, uSize: [W, H] });
      // (at so many px from the rim, straight in from its nearest point)
      return [12, 20, 30, 60].map((px) => f('deepLit', f('deepLow', deepUnproject(d, W, H, 0.5 * W + (d.h0Px - px) * d.nx, 0.5 * H + (d.h0Px - px) * d.ny, true).p)));
    });
    lit[0].forEach((v, i) => { out += v < 0.99; assert.ok(Math.abs(v - lit[1][i]) < 1e-5, `chart ${chart}, the rim ${dr} radii away: ${lit[0].map((x) => x.toFixed(2))} and ${lit[1].map((x) => x.toFixed(2))}`); });
  }
  assert.ok(out > 3 && new Set(sent.map((v) => v.toFixed(3))).size > 3, `${out} places where a mark goes out, told by ${sent}`);
});

test('what a hand has done with an open tile is told in an address from where the view is told, and read again from there: it takes each place of the picture where it took it', () => {
  const R = 0.47 * H, M = mul(rot(0.7), mul(tx(1.3), rot(-0.2))); let other = 0;
  for (const chart of [0, 2, 4, 1]) for (const dr of [0.4, 3, 12]) {
    const told = deepOfLink({ logZ: Math.log(20), dr, da: chart === 0 || chart === 2 ? 0.8 : 0, ls: null }, chart, R, chart === 4 ? H / Math.PI : R), d = deepStood(told), S = deepRise(told, d), by = deepMotionTold(d, M), at = `chart ${chart}, the rim ${dr} radii away`;
    for (const p of [ORIGIN, apply(tx(0.8), ORIGIN)]) { const was = apply(S, apply(M, p)), is = apply(by, apply(S, p)); is.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 1e-9 * was[2], `${at}: another place`)); }
    deepMotionTold(d, by, true).forEach((v, i) => assert.ok(Math.abs(v - M[i]) < 1e-9 * (1 + Math.abs(M[i])), `${at}: read again`)); other += Math.abs(by[8] - M[8]) > 1e-3;
  }
  assert.ok(other >= 6, `${other} told otherwise than in the camera's own frame`); assert.equal(deepMotionTold(null, M), M);
});
