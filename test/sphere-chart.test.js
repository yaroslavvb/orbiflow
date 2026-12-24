import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPHERE_CHARTS,
  sphereChartsListed,
  SPHERE_CENTRO_CHARTS,
  SPHERE_NONCENTRO_CHARTS,
  SPHERE_CHART_IDS,
  SPHERE_CHART_NAMES,
  PEIRCE_K,
  PEIRCE_TILE,
  PEIRCE_PERIOD,
  isCentrosymmetricSpec,
  sphereSubtype,
  sphereChartsFor,
  normSphereChart,
  sphereChartOf,
  wrapPeircePan,
  wrapPeirceDelta,
  jacobiSCD,
  peirceToS2,
  s2ToPeirce,
  peirceConformalScale,
  sphereChartGeom,
  sphereScaleAt,
  projectSphere,
  unprojectSphere,
  markAngleSphere,
  peirceLiftCurve,
  peirceVisibleTiles,
  PEIRCE_GLSL,
} from '../src/sphere-chart.js';
import { isSphereDiscChart } from '../src/chart-kinds.js';
import {
  SPHERE_FAMILIES,
  defaultSphere,
  panPeirce,
  recentreSphere,
  sceneSphere,
  pickSphere,
  viewTokenSphere,
  applyViewSphere,
} from '../src/sphere.js';
import { parseSignature, makeModel } from '../src/model.js';
import { FLUID_SHADERS } from '../src/fluid-gl.js';
import { SPHERE_FLUID_SHADERS } from '../src/fluid-sphere-gl.js';

const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sdist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));

test('SPHERE_CHARTS, SPHERE_CENTRO_CHARTS, SPHERE_NONCENTRO_CHARTS, normSphereChart, and sphereChartOf parse URL parameters with subtype validation', () => {
  assert.deepEqual(SPHERE_CENTRO_CHARTS, ['globe', 'stereo', 'peirce', 'mercator', 'projdisc', 'lee']);
  assert.deepEqual(SPHERE_NONCENTRO_CHARTS, ['globe', 'stereo', 'peirce', 'mercator', 'lambert', 'lee']);
  // (by their numbers: an address may name a chart by its number)
  assert.deepEqual(SPHERE_CHARTS, ['globe', 'stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator']);
  // (the short list has Mercator's strip, which he asked for by name three times, and leaves the equal-area disc, by his
  // note of Wed 23 Dec 2026, 17:31, and Lee's triangle to the view's card; a ball that stands in one has it in its list,
  // in its own place)
  assert.deepEqual(sphereChartsListed('centro'), ['globe', 'stereo', 'peirce', 'mercator', 'projdisc']);
  assert.deepEqual(sphereChartsListed('noncentro'), ['globe', 'stereo', 'peirce', 'mercator']);
  assert.deepEqual(sphereChartsListed('noncentro', 'lambert'), ['globe', 'stereo', 'peirce', 'mercator', 'lambert']);
  assert.deepEqual(sphereChartsListed('noncentro', 'lee'), ['globe', 'stereo', 'peirce', 'mercator', 'lee']);
  assert.deepEqual(SPHERE_CHART_IDS, { globe: 0, stereo: 1, peirce: 2, projdisc: 3, lambert: 4, lee: 5, mercator: 6 });
  assert.equal(SPHERE_CHART_NAMES.globe, '3D globe');
  assert.equal(SPHERE_CHART_NAMES.stereo, 'Stereographic');
  assert.equal(SPHERE_CHART_NAMES.peirce, 'Peirce quincuncial');
  assert.equal(SPHERE_CHART_NAMES.projdisc, 'Projective disc');
  assert.equal(SPHERE_CHART_NAMES.lambert, 'Equal-area disc');
  assert.equal(SPHERE_CHART_NAMES.lee, 'Lee tetrahedral');
  assert.equal(SPHERE_CHART_NAMES.mercator, 'Mercator');
  assert.equal(isSphereDiscChart('globe'), true);
  assert.equal(isSphereDiscChart('projdisc'), true);
  assert.equal(isSphereDiscChart('lambert'), true);
  assert.equal(isSphereDiscChart('stereo'), false);
  assert.equal(isSphereDiscChart('peirce'), false);
  assert.deepEqual(sphereChartsFor('centro'), SPHERE_CENTRO_CHARTS);
  assert.deepEqual(sphereChartsFor('noncentro'), SPHERE_NONCENTRO_CHARTS);
  assert.deepEqual(sphereChartsFor(null), SPHERE_CHARTS);

  assert.equal(normSphereChart('stereo'), 'stereo');
  assert.equal(normSphereChart(1), 'stereo');
  assert.equal(normSphereChart('peirce'), 'peirce');
  assert.equal(normSphereChart(2), 'peirce');
  assert.equal(normSphereChart('projdisc'), 'projdisc');
  assert.equal(normSphereChart(3), 'projdisc');
  assert.equal(normSphereChart('lambert'), 'lambert');
  assert.equal(normSphereChart(4), 'lambert');
  assert.equal(normSphereChart('globe'), 'globe');
  assert.equal(normSphereChart('disc'), 'globe');
  assert.equal(normSphereChart('projdisc', 'centro'), 'projdisc');
  assert.equal(normSphereChart(3, 'centro'), 'projdisc');
  assert.equal(normSphereChart('projdisc', 'noncentro'), 'globe');
  assert.equal(normSphereChart(3, 'noncentro'), 'globe');
  assert.equal(normSphereChart('lambert', 'noncentro'), 'lambert');
  assert.equal(normSphereChart(4, 'noncentro'), 'lambert');
  assert.equal(normSphereChart('lambert', 'centro'), 'globe');
  assert.equal(normSphereChart(4, 'centro'), 'globe');

  assert.equal(sphereChartOf('#k=*532&chart=stereo'), 'stereo');
  assert.equal(sphereChartOf('#k=532&chart=peirce'), 'peirce');
  assert.equal(sphereChartOf('?chart=peirce#k=*432'), 'peirce');
  assert.equal(sphereChartOf('#k=*532&chart=projdisc', 'centro'), 'projdisc');
  assert.equal(sphereChartOf('#k=532&chart=projdisc', 'noncentro'), 'globe');
  assert.equal(sphereChartOf('#k=532&chart=lambert', 'noncentro'), 'lambert');
  assert.equal(sphereChartOf('#k=*532&chart=lambert', 'centro'), 'globe');
  assert.equal(sphereChartOf('#k=*532&chart=globe'), 'globe');
  assert.equal(sphereChartOf('#k=*532&chart=uhp'), 'globe');
  assert.equal(sphereChartOf('#k=*532'), 'globe');
  assert.equal(sphereChartOf(''), 'globe');
  assert.equal(sphereChartOf(null), 'globe');
});

test('isCentrosymmetricSpec and sphereSubtype match -I in defaultSphere(sig).group for all spherical families (n = 1..12)', () => {
  const hasNegI = (group) => group.some((g) => g?.M && g.M[0] < -0.9999 && g.M[4] < -0.9999 && g.M[8] < -0.9999);
  let checked = 0;
  for (const fam of SPHERE_FAMILIES) {
    const ns = fam.includes('n') ? Array.from({ length: 12 }, (_, i) => i + 1) : [null];
    for (const n of ns) {
      const tok = n !== null && n >= 10 ? `(${n})` : String(n);
      const sigStr = n === null ? fam : fam.replace(/n/g, tok);
      const parsed = parseSignature(sigStr);
      const st = defaultSphere(parsed);
      const model = makeModel(parsed);
      const expected = hasNegI(st.group);
      assert.equal(isCentrosymmetricSpec(st.spec), expected, `${sigStr} (${st.spec.family}, n=${st.spec.n}): isCentrosymmetricSpec`);
      assert.equal(sphereSubtype(model), expected ? 'centro' : 'noncentro', `${sigStr}: sphereSubtype(model)`);
      assert.equal(sphereSubtype({ kind: 'S', st: { spec: st.spec } }), expected ? 'centro' : 'noncentro', `${sigStr}: spec fallback`);
      checked++;
    }
  }
  assert.ok(checked >= 80);
  assert.equal(sphereSubtype(null), null);
  assert.equal(sphereSubtype(makeModel(parseSignature('3333'))), null);
  assert.equal(sphereSubtype(makeModel(parseSignature('442'))), null);
});

test('jacobiSCD satisfies exact elliptic identities and 4K periodicity at k = 1/sqrt(2)', () => {
  const [s0, c0, d0] = jacobiSCD(0);
  assert.ok(Math.abs(s0) < 1e-14 && Math.abs(c0 - 1) < 1e-14 && Math.abs(d0 - 1) < 1e-14);
  const [sK, cK, dK] = jacobiSCD(PEIRCE_K);
  assert.ok(Math.abs(sK - 1) < 1e-14 && Math.abs(cK) < 1e-14 && Math.abs(dK - Math.SQRT1_2) < 1e-14);

  for (let i = -20; i <= 20; i++) {
    const t = i * 0.37;
    const [sn, cn, dn] = jacobiSCD(t);
    assert.ok(Math.abs(sn * sn + cn * cn - 1) < 1e-14, `sn^2 + cn^2 = 1 at t=${t}`);
    assert.ok(Math.abs(0.5 * sn * sn + dn * dn - 1) < 1e-14, `0.5 sn^2 + dn^2 = 1 at t=${t}`);
    const [snP, cnP, dnP] = jacobiSCD(t + PEIRCE_PERIOD);
    assert.ok(Math.hypot(sn - snP, cn - cnP, dn - dnP) < 1e-13, `4K periodicity at t=${t}`);
  }
});

test('s2ToPeirce <-> peirceToS2 exact round-trip and doubly periodic deck-group tiling invariance', () => {
  const specials = [
    [[0, 0, 1], [0, 0]],
    [[1, 0, 0], [PEIRCE_K, 0]],
    [[-1, 0, 0], [-PEIRCE_K, 0]],
    [[0, 1, 0], [0, PEIRCE_K]],
    [[0, -1, 0], [0, -PEIRCE_K]],
    [[Math.SQRT1_2, Math.SQRT1_2, 0], [0.5 * PEIRCE_K, 0.5 * PEIRCE_K]],
    [[-Math.SQRT1_2, Math.SQRT1_2, 0], [-0.5 * PEIRCE_K, 0.5 * PEIRCE_K]],
  ];
  for (const [p, wantZ] of specials) {
    const Z = s2ToPeirce(p);
    assert.ok(Math.hypot(Z[0] - wantZ[0], Z[1] - wantZ[1]) < 1e-12, `special point ${p}`);
    const back = peirceToS2(Z[0], Z[1]);
    assert.ok(sdist(p, back) < 1e-12, `round-trip special ${p}`);
  }
  // South pole maps to corners (+-K, +-K)
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const sp = peirceToS2(sx * PEIRCE_K, sy * PEIRCE_K);
    assert.ok(sdist(sp, [0, 0, -1]) < 1e-12, `south pole corner (${sx}, ${sy})`);
  }

  // 400 deterministic points across all 8 octants + all 9 neighboring deck tiles
  let maxErr = 0;
  for (let i = 0; i < 400; i++) {
    const phi = (i * 2.399963229728653) % (2 * Math.PI);
    const z = 1 - (2 * (i + 0.5)) / 400;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const p = [r * Math.cos(phi), r * Math.sin(phi), z];
    const Z = s2ToPeirce(p);
    assert.ok(Math.abs(Z[0]) <= PEIRCE_K + 1e-12 && Math.abs(Z[1]) <= PEIRCE_K + 1e-12);
    for (let m = -1; m <= 1; m++) {
      for (let n = -1; n <= 1; n++) {
        const even = ((m + n) & 1) === 0;
        const u = even ? m * PEIRCE_TILE + Z[0] : m * PEIRCE_TILE - Z[0];
        const v = even ? n * PEIRCE_TILE + Z[1] : n * PEIRCE_TILE - Z[1];
        const back = peirceToS2(u, v);
        const err = sdist(p, back);
        if (err > maxErr) maxErr = err;
      }
    }
  }
  assert.ok(maxErr < 1e-11, `Peirce round-trip & tiling maxErr=${maxErr}`);
});

test('projectSphere / unprojectSphere round-trips and conformal scale + markAngleSphere match finite differences', () => {
  const pts = [
    norm3([0.1, -0.2, 0.97]),
    norm3([0.45, 0.35, 0.82]),
    norm3([-0.6, 0.25, 0.76]),
    norm3([0.3, -0.5, -0.81]),
    norm3([-0.4, -0.4, -0.82]),
  ];

  for (const chart of SPHERE_CHARTS) {
    const pan = chart === 'peirce' ? [0.73, -1.15] : [0, 0];
    const G = sphereChartGeom(chart, 900, 700, pan);
    if (chart === 'globe' || chart === 'projdisc' || chart === 'lambert') {
      assert.equal(unprojectSphere(G, G.cx + G.Rpx * 1.05, G.cy), null, `${chart} outside rim returns null`);
    }
    for (const p of pts) {
      if ((chart === 'globe' || chart === 'projdisc') && p[2] <= 0.05) continue;
      const [sx, sy, k] = projectSphere(G, p);
      const back = unprojectSphere(G, sx, sy);
      assert.ok(back !== null, `${chart} unproject returned null`);
      assert.ok(sdist(p, back.p) < 1e-10, `${chart} round-trip err=${sdist(p, back.p)}`);
      assert.ok(Math.abs(k - sphereScaleAt(G, p)) < 1e-10);

      // Build orthonormal tangent basis (e1, e2) at p and check conformality / equal-area + markAngleSphere!
      const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const e1 = norm3([ref[1] * p[2] - ref[2] * p[1], ref[2] * p[0] - ref[0] * p[2], ref[0] * p[1] - ref[1] * p[0]]);
      const e2 = norm3([p[1] * e1[2] - p[2] * e1[1], p[2] * e1[0] - p[0] * e1[2], p[0] * e1[1] - p[1] * e1[0]]);
      const eps = 1e-5;
      const p1 = norm3([p[0] + eps * e1[0], p[1] + eps * e1[1], p[2] + eps * e1[2]]);
      const p2 = norm3([p[0] + eps * e2[0], p[1] + eps * e2[1], p[2] + eps * e2[2]]);
      const q1 = projectSphere(G, p1);
      const q2 = projectSphere(G, p2);
      const d1x = (q1[0] - sx) / eps, d1y = (q1[1] - sy) / eps;
      const d2x = (q2[0] - sx) / eps, d2y = (q2[1] - sy) / eps;
      if (chart === 'stereo' || chart === 'peirce' || chart === 'projdisc') {
        const s1 = Math.hypot(d1x, d1y), s2 = Math.hypot(d2x, d2y);
        assert.ok(Math.abs(s1 - k) / k < 1e-3, `${chart} conformal scale1=${s1} vs ${k}`);
        assert.ok(Math.abs(s2 - k) / k < 1e-3, `${chart} conformal scale2=${s2} vs ${k}`);
        const cosAng = (d1x * d2x + d1y * d2y) / (s1 * s2);
        assert.ok(Math.abs(cosAng) < 1e-3, `${chart} orthogonality cos=${cosAng}`);
      } else if (chart === 'lambert') {
        const areaJac = Math.abs(d1x * d2y - d1y * d2x);
        assert.ok(Math.abs(areaJac - k * k) / (k * k) < 1e-3, `lambert equal-area Jacobian=${areaJac} vs ${k * k}`);
      }
      const T = [e1[0], e2[0], p[0], e1[1], e2[1], p[1], e1[2], e2[2], p[2]];
      const angGot = markAngleSphere(G, T, p);
      const angFD = Math.atan2(d1y, d1x);
      const diff = Math.atan2(Math.sin(angGot - angFD), Math.cos(angGot - angFD));
      assert.ok(Math.abs(diff) < 1e-3, `${chart} markAngleSphere diff=${diff}`);
    }
  }

  // Exact pole symmetry of Peirce conformal scale
  assert.ok(Math.abs(peirceConformalScale([0, 0, 1]) - Math.SQRT1_2) < 1e-14);
  assert.ok(Math.abs(peirceConformalScale([0, 0, -1]) - Math.SQRT1_2) < 1e-14);
  assert.ok(Math.abs(peirceConformalScale([Math.SQRT1_2, Math.SQRT1_2, 0]) - 1) < 1e-14);
});

test('peirceLiftCurve classifies 0-branch, 1-branch, 2-branch great circles, and filled hemisphere strips cleanly', () => {
  const circleAround = (center, radius, N = 72) => {
    const c = norm3(center);
    const ref = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e1 = norm3([ref[1] * c[2] - ref[2] * c[1], ref[2] * c[0] - ref[0] * c[2], ref[0] * c[1] - ref[1] * c[0]]);
    const e2 = norm3([c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]]);
    return Array.from({ length: N }, (_, i) => {
      const a = (2 * Math.PI * i) / N, sr = Math.sin(radius), cr = Math.cos(radius);
      return norm3([
        cr * c[0] + sr * (Math.cos(a) * e1[0] + Math.sin(a) * e2[0]),
        cr * c[1] + sr * (Math.cos(a) * e1[1] + Math.sin(a) * e2[1]),
        cr * c[2] + sr * (Math.cos(a) * e1[2] + Math.sin(a) * e2[2]),
      ]);
    });
  };

  // 0 branch points: south pole cap closes cleanly in 1 lap across all 4 corner tiles
  const sp = peirceLiftCurve(circleAround([0, 0, -1], 0.45), true, true);
  assert.equal(sp.kind, 'closed');
  assert.equal(sp.evenOnly, false);
  assert.ok(sp.pts.length >= 72);

  // 1 branch point: cap around (1, 0, 0) doubles into a 2-fold symmetric closed loop
  const br = peirceLiftCurve(circleAround([1, 0, 0], 0.35), true, true);
  assert.equal(br.kind, 'closed');
  assert.equal(br.evenOnly, true);
  assert.ok(br.pts.length >= 140);

  // 2 branch points: generic great circle lifts to a periodic wave with period (+-2K, +-2K)
  const gc = peirceLiftCurve(circleAround([0.3, 0.4, 0.866], Math.PI / 2, 96), true, false);
  assert.equal(gc.kind, 'wave');
  assert.ok(gc.period && Math.abs(Math.abs(gc.period[0]) - PEIRCE_TILE) < 1e-9 && Math.abs(Math.abs(gc.period[1]) - PEIRCE_TILE) < 1e-9);

  // 2 branch points filled pebble cap: pairs into a closed 1-period diagonal strip
  const cap2 = peirceLiftCurve(circleAround([Math.SQRT1_2, Math.SQRT1_2, 0], 1.35, 96), true, true);
  assert.equal(cap2.kind, 'strip');
  assert.equal(cap2.evenOnly, true);
  assert.ok(cap2.pts.length >= 190);

  // Visible tiles cover the viewport
  const tiles = peirceVisibleTiles(sphereChartGeom('peirce', 800, 600, [0, 0]));
  assert.ok(tiles.length >= 9 && tiles.some((t) => t.m === 0 && t.n === 0 && t.even));
});

test('panPeirce, wrapPeircePan, viewTokenSphere (4 and 6 fields), recentreSphere, and full-sphere pickSphere', () => {
  const st = defaultSphere('*532');
  assert.deepEqual(st.peircePan, [0, 0]);
  // Default unpanned token keeps exact 4-number backward-compatible format
  const tok4 = viewTokenSphere(st);
  assert.equal(tok4.split('_').length, 4);

  // Infinite pan wraps seamlessly modulo 4K
  panPeirce(st, 3.5 * PEIRCE_PERIOD + 1.25, -2.0 * PEIRCE_PERIOD - 0.75);
  assert.ok(Math.abs(st.peircePan[0] - (1.25 - PEIRCE_TILE)) < 1e-10 || Math.abs(st.peircePan[0] - (1.25 + PEIRCE_TILE - PEIRCE_PERIOD)) < 1e-10);
  const [wx, wy] = wrapPeircePan(100 * PEIRCE_PERIOD + 0.5, -50 * PEIRCE_PERIOD - 0.8);
  assert.ok(Math.abs(wx - 0.5) < 1e-10 && Math.abs(wy + 0.8) < 1e-10);

  // Panned token encodes 6 numbers and round-trips cleanly
  st.peircePan = [1.1, -0.9];
  const tok6 = viewTokenSphere(st);
  assert.equal(tok6.split('_').length, 6);
  const st2 = defaultSphere('*532');
  assert.equal(applyViewSphere(st2, tok6), true);
  assert.ok(Math.abs(st2.peircePan[0] - 1.1) < 1e-6 && Math.abs(st2.peircePan[1] + 0.9) < 1e-6);

  // Backward-compat 4-field token resets peircePan to [0, 0]
  assert.equal(applyViewSphere(st2, tok4), true);
  assert.deepEqual(st2.peircePan, [0, 0]);

  // recentreSphere resets peircePan too
  st2.peircePan = [1.5, 1.5];
  recentreSphere(st2);
  assert.deepEqual(st2.peircePan, [0, 0]);

  // fullSphere pickSphere finds back-hemisphere cone points for stereo/peirce
  const sc = sceneSphere(st);
  const backCone = sc.cones.find((c) => c.p[2] < -0.5);
  assert.ok(backCone, 'should have a back-hemisphere cone point');
  const hitBack = pickSphere(st, sc, backCone.p, 0.2, true);
  assert.ok(hitBack && hitBack.f === backCone.f);
});

test('PEIRCE_GLSL and fluid-sphere-gl.js spherical shaders expose stereo & peirce uniforms cleanly', () => {
  assert.match(PEIRCE_GLSL, /vec3 peirceToS2\(vec2 Z\)/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /uniform int uSphereChart;/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /uniform float uSphereScale;/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /uniform vec2 uPeircePan;/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /peirceToS2\(/);
});

test('wrapPeirceDelta takes the step between two pans the short way, with the bits of the wrap written out before it', () => {
  // (as fidelity-math.js wrote it until Sun 13 Dec 2026; fluid-sphere-gl.js, fluid-domain-splats.js and page-loop.js
  //  still do, until the levers' wave: the helper must give what they give, number for number)
  const was = (d) => { if (d > PEIRCE_TILE) d -= PEIRCE_PERIOD; else if (d < -PEIRCE_TILE) d += PEIRCE_PERIOD; return d; };
  const beside = (x, up) => { const b = new Float64Array([x]), u = new BigInt64Array(b.buffer); u[0] += (x > 0) === up ? 1n : -1n; return b[0]; };
  const steps = [0, -0, NaN, Infinity, -Infinity, 5e-324, 1e-300, 1e300, -1e300, PEIRCE_PERIOD, -PEIRCE_PERIOD, 2 * PEIRCE_PERIOD];
  for (const e of [PEIRCE_TILE, -PEIRCE_TILE]) steps.push(e, beside(e, true), beside(e, false));
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 20000; i++) {
    const a = wrapPeircePan((rnd() - 0.5) * 30, (rnd() - 0.5) * 30), b = wrapPeircePan((rnd() - 0.5) * 30, (rnd() - 0.5) * 30);
    steps.push(a[0] - b[0], a[1] - b[1]);
  }
  const differ = steps.filter((d) => !Object.is(wrapPeirceDelta(d), was(d)));
  assert.deepEqual(differ, [], 'the same bits as the wrap written out');
  assert.ok(steps.filter((d) => Math.abs(d) > PEIRCE_TILE).length > 1000, 'and many of the steps cross the seam');
  assert.equal(wrapPeirceDelta(PEIRCE_TILE), PEIRCE_TILE, 'a step of a tile exactly is left as it is');
  assert.equal(wrapPeirceDelta(PEIRCE_TILE + 0.5), PEIRCE_TILE + 0.5 - PEIRCE_PERIOD);
  assert.equal(wrapPeirceDelta(-PEIRCE_TILE - 0.5), -PEIRCE_TILE - 0.5 + PEIRCE_PERIOD);
});
