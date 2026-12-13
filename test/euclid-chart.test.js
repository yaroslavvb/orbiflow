import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUCLID_WALLPAPER_CHARTS,
  EUCLID_FRIEZE_CHARTS,
  defaultEuclidChart,
  EUCLID_ROSETTE_CHARTS,
  EUCLID_CHARTS,
  EUCLID_CHART_IDS,
  EUCLID_RING_COPIES,
  RING_KAPPA,
  LP_PAN_Y_MIN,
  LP_PAN_Y_MAX,
  clampLpPanY,
  euclidSubtype,
  euclidChartsFor,
  normEuclidChart,
  nextEuclidChart,
  euclidChartOf,
  euclidChartName,
  euclidChartNext,
  euclidChartGeom,
  projectEuclid,
  projectEuclidInto,
  unprojectEuclid,
  euclidScaleAt,
  euclidVisible,
  euclidMarkAngle,
  euclidViewRadius,
  defaultRiemannView,
  stepRiemannView,
  spinRiemannView,
  projJacobian,
  riemannJacobian,
} from '../src/euclid-chart.js';
import { makeModel, parseSignature } from '../src/model.js';

function assertSO3(R, label = 'R') {
  assert.equal(R.length, 9, `${label} length`);
  const det = R[0] * (R[4] * R[8] - R[5] * R[7])
    - R[1] * (R[3] * R[8] - R[5] * R[6])
    + R[2] * (R[3] * R[7] - R[4] * R[6]);
  assert.ok(Math.abs(det - 1) < 1e-12, `${label} det=${det}`);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += R[3 * k + i] * R[3 * k + j];
      const want = i === j ? 1 : 0;
      assert.ok(Math.abs(s - want) < 1e-12, `${label} (R^T R)[${i},${j}]=${s}`);
    }
  }
}

test('constants, euclidSubtype, euclidChartsFor, normEuclidChart, nextEuclidChart, and euclidChartOf', () => {
  assert.deepEqual(EUCLID_WALLPAPER_CHARTS, ['plane', 'proj', 'riemann']);
  // (his note of Fri 11 Dec 2026, 11:41: "for the frieze patterns, make the flat strip the default view". From Sun 6
  //  Dec, at his word of that day, a frieze opened in its ring; the ring is its second view now. It has no sphere.)
  assert.deepEqual(EUCLID_FRIEZE_CHARTS, ['plane', 'ring']);
  assert.equal(defaultEuclidChart('frieze'), 'plane');
  assert.equal(defaultEuclidChart('wallpaper'), 'plane');
  assert.equal(defaultEuclidChart('rosette'), 'plane');
  assert.equal(defaultEuclidChart(), 'plane');
  assert.deepEqual(EUCLID_ROSETTE_CHARTS, ['plane', 'logpolar', 'riemann']);
  assert.deepEqual(EUCLID_CHARTS, ['plane', 'proj', 'riemann', 'ring', 'logpolar']);
  assert.deepEqual(EUCLID_CHART_IDS, { plane: 0, proj: 1, riemann: 2, ring: 3, logpolar: 4 });
  assert.equal(EUCLID_RING_COPIES, 8);
  assert.ok(Math.abs(RING_KAPPA - 8 / Math.PI) < 1e-15);
  assert.equal(LP_PAN_Y_MIN, -2.2);
  assert.equal(LP_PAN_Y_MAX, 1.4);

  // clampLpPanY
  assert.equal(clampLpPanY(-10), -2.2);
  assert.equal(clampLpPanY(10), 1.4);
  assert.equal(clampLpPanY(0.25), 0.25);
  assert.equal(clampLpPanY(NaN), 0);
  assert.equal(clampLpPanY(Infinity), 0);

  // euclidSubtype across all geometries
  assert.equal(euclidSubtype(makeModel(parseSignature('2222'))), 'wallpaper');
  assert.equal(euclidSubtype(makeModel(parseSignature('333'))), 'wallpaper');
  assert.equal(euclidSubtype(makeModel(parseSignature('*632'))), 'wallpaper');
  assert.equal(euclidSubtype(makeModel(parseSignature('o'))), 'wallpaper');
  assert.equal(euclidSubtype(makeModel(parseSignature('ii'))), 'frieze');
  assert.equal(euclidSubtype(makeModel(parseSignature('2*i'))), 'frieze');
  assert.equal(euclidSubtype(makeModel(parseSignature('5.'))), 'rosette');
  assert.equal(euclidSubtype(makeModel(parseSignature('*5.'))), 'rosette');
  assert.equal(euclidSubtype(makeModel(parseSignature('.'))), 'rosette');
  assert.equal(euclidSubtype(makeModel(parseSignature('237'))), null);
  assert.equal(euclidSubtype(makeModel(parseSignature('332'))), null);
  assert.equal(euclidSubtype(makeModel(parseSignature('3'))), null);
  assert.equal(euclidSubtype(null), null);

  // Subtype chart lists and cycling
  assert.deepEqual(euclidChartsFor('wallpaper'), EUCLID_WALLPAPER_CHARTS);
  assert.deepEqual(euclidChartsFor('frieze'), EUCLID_FRIEZE_CHARTS);
  assert.deepEqual(euclidChartsFor('rosette'), EUCLID_ROSETTE_CHARTS);

  assert.equal(normEuclidChart(1, 'wallpaper'), 'proj');
  assert.equal(normEuclidChart('PROJ', 'wallpaper'), 'proj');
  assert.equal(normEuclidChart('ring', 'wallpaper'), 'plane');
  assert.equal(normEuclidChart(3, 'frieze'), 'ring');
  assert.equal(normEuclidChart('logpolar', 'frieze'), 'plane');
  assert.equal(normEuclidChart('riemann', 'frieze'), 'plane');
  assert.equal(normEuclidChart(2, 'frieze'), 'plane');
  assert.equal(normEuclidChart('plane', 'frieze'), 'plane');
  assert.equal(normEuclidChart('ring', 'frieze'), 'ring');
  assert.equal(normEuclidChart(undefined, 'frieze'), 'plane');
  assert.equal(normEuclidChart(4, 'rosette'), 'logpolar');
  assert.equal(normEuclidChart(2, 'rosette'), 'riemann');
  assert.equal(normEuclidChart('bogus', 'rosette'), 'plane');

  assert.equal(nextEuclidChart('plane', 'wallpaper'), 'proj');
  assert.equal(nextEuclidChart('proj', 'wallpaper'), 'riemann');
  assert.equal(nextEuclidChart('riemann', 'wallpaper'), 'plane');
  assert.equal(nextEuclidChart('ring', 'frieze'), 'plane');
  assert.equal(nextEuclidChart('plane', 'frieze'), 'ring');
  assert.equal(nextEuclidChart('riemann', 'frieze'), 'ring');    // (no such view: taken for the strip, whose next is the ring)
  assert.equal(nextEuclidChart('plane', 'rosette'), 'logpolar');
  assert.equal(nextEuclidChart('logpolar', 'rosette'), 'riemann');
  assert.equal(nextEuclidChart('riemann', 'rosette'), 'plane');

  // URL parsing
  assert.equal(euclidChartOf('#k=333&chart=proj', 'wallpaper'), 'proj');
  assert.equal(euclidChartOf('?chart=riemann#k=2222', 'wallpaper'), 'riemann');
  assert.equal(euclidChartOf('?chart=proj#k=333&chart=riemann', 'wallpaper'), 'riemann');
  assert.equal(euclidChartOf('?chart=ring#k=ii&chart=proj', 'frieze'), 'ring');
  assert.equal(euclidChartOf('#k=ii&chart=ring', 'frieze'), 'ring');
  assert.equal(euclidChartOf('#k=5.&chart=logpolar', 'rosette'), 'logpolar');
  assert.equal(euclidChartOf('#k=5.&chart=ring', 'rosette'), 'plane');
  assert.equal(euclidChartOf('', 'wallpaper'), 'plane');
  assert.equal(euclidChartOf(null, 'frieze'), 'plane');
  assert.equal(euclidChartOf('', 'frieze'), 'plane');
  assert.equal(euclidChartOf('#k=ii', 'frieze'), 'plane');
  assert.equal(euclidChartOf('#k=ii&chart=plane', 'frieze'), 'plane');
  assert.equal(euclidChartOf('#k=ii&chart=riemann', 'frieze'), 'plane');   // (an older address of the view that is gone)
  assert.equal(euclidChartOf('#k=333', 'wallpaper'), 'plane');
  assert.equal(euclidChartOf('#k=5.', 'rosette'), 'plane');

  // Labels & button descriptions
  assert.equal(euclidChartName('plane', 'wallpaper'), 'Flat plane');
  assert.equal(euclidChartName('plane', 'frieze'), 'Flat strip');
  assert.equal(euclidChartName('proj', 'wallpaper'), 'Projective disc');
  assert.equal(euclidChartName('riemann', 'rosette'), 'Riemann sphere');
  assert.equal(euclidChartName('ring', 'frieze'), 'Conformal ring');
  assert.equal(euclidChartName('logpolar', 'rosette'), 'Log-polar strip');

  assert.equal(euclidChartNext('plane', 'wallpaper'), 'flat plane');
  assert.equal(euclidChartNext('plane', 'frieze'), 'flat strip');
  assert.equal(euclidChartNext('proj', 'wallpaper'), 'projective disc');
  assert.equal(euclidChartNext('riemann', 'wallpaper'), 'Riemann sphere');
  assert.equal(euclidChartNext('ring', 'frieze'), 'conformal ring');
  assert.equal(euclidChartNext('logpolar', 'rosette'), 'log-polar strip');

  for (const [sub, charts] of [
    ['wallpaper', EUCLID_WALLPAPER_CHARTS],
    ['frieze', EUCLID_FRIEZE_CHARTS],
    ['rosette', EUCLID_ROSETTE_CHARTS],
  ]) {
    // (names alone, and no description of a chart: his note of Thu 10 Dec 2026, 12:44)
    for (const c of charts) assert.equal(euclidChartName(c, sub).toLowerCase(), euclidChartNext(c, sub).toLowerCase());
  }
});

test('forward/inverse round-trip accuracy < 1e-11 across all 5 charts and boundary handling', () => {
  const configs = [
    { chart: 'plane', subtype: 'wallpaper', pts: [[0, 0], [0.7, -0.4], [-1.3, 1.1], [2.2, -1.8]] },
    { chart: 'proj', subtype: 'wallpaper', pts: [[0, 0], [0.5, -0.3], [-1.8, 1.4], [4.2, -3.1]] },
    { chart: 'riemann', subtype: 'wallpaper', pts: [[0, 0], [0.4, 0.6], [-1.1, 0.3], [0.8, -0.2]] },
    { chart: 'riemann', subtype: 'rosette', pts: [[0, 0], [0.5, 0.4], [-0.9, 0.2], [0.6, -0.1]] },
    { chart: 'ring', subtype: 'frieze', pts: [[0, 0], [2.3, 0.4], [-5.1, -0.7], [7.2, 0.85]] },
    { chart: 'logpolar', subtype: 'rosette', pts: [[0.5, 0.4], [-1.2, 0.8], [0.15, -1.5], [-0.4, -0.9]] },
  ];

  const out = [0, 0, 0];
  for (const cfg of configs) {
    for (const zoom of [0.5, 1, 2.2]) {
      const G = euclidChartGeom(cfg.chart, 1000, 800, {
        subtype: cfg.subtype,
        zoom,
        cellScale: 0.85,
        lpPanY: cfg.chart === 'logpolar' ? -0.35 : 0,
      });
      for (const [wx, wy] of cfg.pts) {
        const p = [wx, wy, 1];
        const res = projectEuclidInto(G, p, out);
        assert.equal(res, out);
        assert.ok(Number.isFinite(out[0]) && Number.isFinite(out[1]) && out[2] > 0, `${cfg.chart} visible`);
        assert.equal(euclidVisible(G, p), true);
        assert.equal(euclidScaleAt(G, p), out[2]);

        const back = unprojectEuclid(G, out[0], out[1]);
        assert.ok(back !== null, `${cfg.chart} zoom=${zoom} unproject returned null`);
        const err = Math.hypot(back.z[0] - wx, back.z[1] - wy);
        assert.ok(err < 1e-11, `${cfg.chart} (${cfg.subtype}) zoom=${zoom} err=${err}`);
        assert.equal(back.p[2], 1);
      }
    }
  }

  // Outside-chart rejections and clamping
  const Gp = euclidChartGeom('proj', 800, 800, { subtype: 'wallpaper' });
  assert.equal(unprojectEuclid(Gp, Gp.cx + Gp.Rpx * 1.001, Gp.cy), null);
  assert.equal(unprojectEuclid(Gp, Gp.cx + Gp.Rpx, Gp.cy), null);
  // Between 0.9994 and 1.0: clamped to r2 = 0.9994
  const rimPt = unprojectEuclid(Gp, Gp.cx + Gp.Rpx * Math.sqrt(0.9999), Gp.cy);
  assert.ok(rimPt !== null);
  const clampedNorm = Gp.projR / Math.sqrt(1 - 0.9994);
  assert.ok(Math.abs(rimPt.z[0] - clampedNorm * Math.sqrt(0.9994)) < 1e-9);

  const Gs = euclidChartGeom('riemann', 800, 800, { subtype: 'wallpaper' });
  assert.equal(unprojectEuclid(Gs, Gs.cx + Gs.Rpx, Gs.cy), null);
  assert.equal(unprojectEuclid(Gs, Gs.cx, Gs.cy - Gs.Rpx * 1.05), null);
  // Back-hemisphere point sets scale to 0 and euclidVisible false
  const farBack = [0, -12, 1];
  const pBack = projectEuclid(Gs, farBack);
  assert.equal(pBack[2], 0);
  assert.equal(euclidVisible(Gs, farBack), false);

  const Gr = euclidChartGeom('ring', 800, 800, { subtype: 'frieze' });
  assert.equal(unprojectEuclid(Gr, Gr.cx + 1.5, Gr.cy), null);
  assert.equal(unprojectEuclid(Gr, Gr.cx, Gr.cy), null);

  // logpolar origin singularity
  const Glp = euclidChartGeom('logpolar', 800, 800, { subtype: 'rosette' });
  assert.equal(projectEuclid(Glp, [0, 0, 1])[2], 0);
  assert.equal(euclidVisible(Glp, [0, 0, 1]), false);
});

test('projJacobian and riemannJacobian match central finite differences', () => {
  const eps = 1e-6;
  const Gp = euclidChartGeom('proj', 900, 700, { subtype: 'wallpaper', cellScale: 0.75 });
  for (const [ux, uy] of [[0, 0], [0.25, -0.3], [-0.6, 0.55], [0.85, -0.35]]) {
    const J = projJacobian(Gp, ux, uy);
    const sx = Gp.cx + Gp.Rpx * ux;
    const sy = Gp.cy - Gp.Rpx * uy;
    const ds = eps * Gp.Rpx;
    const wxp = unprojectEuclid(Gp, sx + ds, sy).z;
    const wxm = unprojectEuclid(Gp, sx - ds, sy).z;
    const wyp = unprojectEuclid(Gp, sx, sy - ds).z;
    const wym = unprojectEuclid(Gp, sx, sy + ds).z;
    const fd = [
      (wxp[0] - wxm[0]) / (2 * eps),
      (wyp[0] - wym[0]) / (2 * eps),
      (wxp[1] - wxm[1]) / (2 * eps),
      (wyp[1] - wym[1]) / (2 * eps),
    ];
    for (let i = 0; i < 4; i++) {
      assert.ok(Math.abs(J[i] - fd[i]) < 1e-7 * (1 + Math.abs(J[i])), `projJacobian[${i}] ${J[i]} vs ${fd[i]}`);
    }
  }

  let R = defaultRiemannView('wallpaper');
  R = stepRiemannView(R, [0, 0, 1], [0.2, -0.15, 0.968]);
  R = spinRiemannView(R, 0.4);
  const Gs = euclidChartGeom('riemann', 900, 700, { subtype: 'wallpaper', riemannView: R, cellScale: 0.8 });
  for (const [ux, uy] of [[0, 0], [0.2, 0.35], [-0.55, 0.25], [0.4, -0.6]]) {
    const J = riemannJacobian(Gs, ux, uy);
    const sx = Gs.cx + Gs.Rpx * ux;
    const sy = Gs.cy - Gs.Rpx * uy;
    const ds = eps * Gs.Rpx;
    const wxp = unprojectEuclid(Gs, sx + ds, sy).z;
    const wxm = unprojectEuclid(Gs, sx - ds, sy).z;
    const wyp = unprojectEuclid(Gs, sx, sy - ds).z;
    const wym = unprojectEuclid(Gs, sx, sy + ds).z;
    const fd = [
      (wxp[0] - wxm[0]) / (2 * eps),
      (wyp[0] - wym[0]) / (2 * eps),
      (wxp[1] - wxm[1]) / (2 * eps),
      (wyp[1] - wym[1]) / (2 * eps),
    ];
    for (let i = 0; i < 4; i++) {
      assert.ok(Math.abs(J[i] - fd[i]) < 1e-7 * (1 + Math.abs(J[i])), `riemannJacobian[${i}] ${J[i]} vs ${fd[i]}`);
    }
  }
});

test('ring (±8L = ±16) and logpolar (±2π) periodicity', () => {
  const Gr = euclidChartGeom('ring', 800, 800, { subtype: 'frieze' });
  const period = EUCLID_RING_COPIES * 2; // 16
  for (const [x, y] of [[-4.3, -0.6], [0, 0.2], [5.7, 0.85]]) {
    const p0 = projectEuclid(Gr, [x, y, 1]);
    const pPlus = projectEuclid(Gr, [x + period, y, 1]);
    const pMinus = projectEuclid(Gr, [x - period, y, 1]);
    assert.ok(Math.hypot(p0[0] - pPlus[0], p0[1] - pPlus[1]) < 1e-11);
    assert.ok(Math.hypot(p0[0] - pMinus[0], p0[1] - pMinus[1]) < 1e-11);
    assert.ok(Math.abs(p0[2] - pPlus[2]) < 1e-12);
  }

  const Glp = euclidChartGeom('logpolar', 960, 720, { subtype: 'rosette', lpPanY: 0.4 });
  const p = [0.8, 1.3, 1];
  const s0 = projectEuclid(Glp, p, 0);
  const sPlus = projectEuclid(Glp, p, 2 * Math.PI);
  const sMinus = projectEuclid(Glp, p, -2 * Math.PI);
  assert.ok(Math.abs(sPlus[0] - s0[0] - 2 * Math.PI * Glp.lpScale) < 1e-10);
  assert.ok(Math.abs(sMinus[0] - s0[0] + 2 * Math.PI * Glp.lpScale) < 1e-10);
  assert.equal(sPlus[1], s0[1]);

  const u0 = unprojectEuclid(Glp, s0[0], s0[1]);
  const uPlus = unprojectEuclid(Glp, sPlus[0], sPlus[1]);
  const uMinus = unprojectEuclid(Glp, sMinus[0], sMinus[1]);
  assert.ok(Math.hypot(uPlus.z[0] - u0.z[0], uPlus.z[1] - u0.z[1]) < 1e-11);
  assert.ok(Math.hypot(uMinus.z[0] - u0.z[0], uMinus.z[1] - u0.z[1]) < 1e-11);
});

test('riemann SO(3) orthogonality, defaultRiemannView tilts, stepRiemannView, spinRiemannView, and pole clamping', () => {
  for (const [sub, deg] of [['rosette', 22], ['wallpaper', 32], ['frieze', 35]]) {
    const R = defaultRiemannView(sub);
    assertSO3(R, `defaultRiemannView(${sub})`);
    // North Pole q = (0, 0, 1) -> p = (0, +sin(a), cos(a))
    const a = (deg * Math.PI) / 180;
    const pN = [R[2], R[5], R[8]];
    assert.ok(Math.hypot(pN[0], pN[1] - Math.sin(a), pN[2] - Math.cos(a)) < 1e-12);
  }

  let R = defaultRiemannView('wallpaper');
  const from = [0.2, -0.3, Math.sqrt(1 - 0.04 - 0.09)];
  const to = [-0.4, 0.5, Math.sqrt(1 - 0.16 - 0.25)];
  const R2 = stepRiemannView(R, from, to);
  assertSO3(R2, 'stepRiemannView');
  // Verify R2 * R^T carries `from` to `to`
  const img = [
    (R2[0] * R[0] + R2[1] * R[1] + R2[2] * R[2]) * from[0] + (R2[0] * R[3] + R2[1] * R[4] + R2[2] * R[5]) * from[1] + (R2[0] * R[6] + R2[1] * R[7] + R2[2] * R[8]) * from[2],
    (R2[3] * R[0] + R2[4] * R[1] + R2[5] * R[2]) * from[0] + (R2[3] * R[3] + R2[4] * R[4] + R2[5] * R[5]) * from[1] + (R2[3] * R[6] + R2[4] * R[7] + R2[5] * R[8]) * from[2],
    (R2[6] * R[0] + R2[7] * R[1] + R2[8] * R[2]) * from[0] + (R2[6] * R[3] + R2[7] * R[4] + R2[8] * R[5]) * from[1] + (R2[6] * R[6] + R2[7] * R[7] + R2[8] * R[8]) * from[2],
  ];
  assert.ok(Math.hypot(img[0] - to[0], img[1] - to[1], img[2] - to[2]) < 1e-12);

  // Antipodal trackball step stays valid SO(3)
  const Ranti = stepRiemannView(R2, [0, 0, 1], [0, 0, -1]);
  assertSO3(Ranti, 'antipodal stepRiemannView');

  // Spin around view Z preserves z-component of R * q
  const Rspin = spinRiemannView(R2, 0.73);
  assertSO3(Rspin, 'spinRiemannView');
  assert.ok(Math.hypot(Rspin[6] - R2[6], Rspin[7] - R2[7], Rspin[8] - R2[8]) < 1e-12);

  // Pole clamping: orient South Pole (0, 0, -1) directly toward viewer (0, 0, 1)
  const Rflip = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  assertSO3(Rflip, 'Rflip');
  const Gpole = euclidChartGeom('riemann', 800, 800, { riemannView: Rflip });
  const atSouth = unprojectEuclid(Gpole, Gpole.cx, Gpole.cy);
  assert.ok(atSouth !== null);
  assert.ok(Number.isFinite(atSouth.z[0]) && Number.isFinite(atSouth.z[1]));
  assert.equal(atSouth.z[0], 0);
  assert.equal(atSouth.z[1], 0);
  const nearSouth = unprojectEuclid(Gpole, Gpole.cx + 1e-4 * Gpole.Rpx, Gpole.cy);
  assert.ok(nearSouth !== null && Number.isFinite(nearSouth.z[0]));
  assert.ok(Math.abs(nearSouth.z[0]) <= Gpole.stereoR * 1e4 + 1);
});

test('euclidMarkAngle matches finite differences and euclidViewRadius returns expected bounds', () => {
  const eps = 1e-6;
  const cases = [
    { chart: 'plane', subtype: 'wallpaper', p: [0.4, -0.7] },
    { chart: 'proj', subtype: 'wallpaper', p: [1.3, -0.9] },
    { chart: 'riemann', subtype: 'wallpaper', p: [0.6, 0.5] },
    { chart: 'ring', subtype: 'frieze', p: [2.4, -0.3] },
    { chart: 'logpolar', subtype: 'rosette', p: [0.7, -1.1] },
  ];
  const dirs = [[1, 0], [0, 1], [Math.SQRT1_2, -Math.SQRT1_2], [-0.6, 0.8]];

  for (const tc of cases) {
    const G = euclidChartGeom(tc.chart, 900, 700, { subtype: tc.subtype });
    for (const dir of dirs) {
      const s0 = projectEuclid(G, [tc.p[0], tc.p[1], 1]);
      const s1 = projectEuclid(G, [tc.p[0] + eps * dir[0], tc.p[1] + eps * dir[1], 1]);
      const want = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
      const got = euclidMarkAngle(G, tc.p, dir);
      let diff = got - want;
      diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
      assert.ok(Math.abs(diff) < 1e-5, `${tc.chart} dir=${dir} angle diff=${diff}`);
    }
  }

  // euclidViewRadius
  const Gpl = euclidChartGeom('plane', 1000, 800, { subtype: 'wallpaper' });
  assert.ok(Math.abs(euclidViewRadius(Gpl) - (Math.hypot(1000, 800) / (2 * Gpl.scaleE) + 0.5)) < 1e-12);
  const Gpr = euclidChartGeom('proj', 1000, 800, { subtype: 'wallpaper', cellScale: 1 });
  assert.ok(Math.abs(euclidViewRadius(Gpr) - Math.min(18, Gpr.projR * 4.5)) < 1e-12);
  const GprSmall = euclidChartGeom('proj', 1000, 800, { subtype: 'wallpaper', cellScale: 0.5 });
  assert.equal(euclidViewRadius(GprSmall), 18);
  const Gri = euclidChartGeom('riemann', 1000, 800, { subtype: 'rosette' });
  assert.ok(Math.abs(euclidViewRadius(Gri) - 1.65 * 4.5) < 1e-12);
  const Grg = euclidChartGeom('ring', 1000, 800, { subtype: 'frieze' });
  assert.equal(euclidViewRadius(Grg), 8.5);
  const Glp = euclidChartGeom('logpolar', 1000, 800, { subtype: 'rosette' });
  assert.equal(euclidViewRadius(Glp), 3.5);
});
