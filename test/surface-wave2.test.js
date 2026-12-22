import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, piecesOf, cutsOf, decode } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { emitPlate } from '../src/gl3-mesh.js';
import { fitsEqui } from '../src/torus-print.js';
import { startRadialParams, radialParam } from '../src/radial-chart.js';

function collectPlate(sig) {
  const m = makeModel(parseSignature(sig));
  const v = { orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) };
  const p = pose(build(v), v).pieces.find((q) => q.shape === 'plate');
  const pos = [], nrm = [], tri = [];
  const G = {
    pn: () => pos.length / 3,
    room: () => {},
    put: (pt, n) => { pos.push(pt[0], pt[1], pt[2]); nrm.push(n[0], n[1], n[2]); },
    tri: (a, b, c) => { tri.push(a, b, c); },
    sheet: () => {},
    faint: () => {},
  };
  const th = { ink: [0.13, 0.13, 0.16], hi: [1, 0.8, 0.16], cut: [0.2, 0.2, 0.25] };
  emitPlate(G, p, { port: () => null, color: () => [0.5, 0.5, 0.5], selected: new Set(), guest: false }, th, []);
  return { p, pos, nrm, tri };
}

test('pure mirror-polygon plates have smooth interior normals with no corner-ray crease (n-1220-114650)', () => {
  for (const sig of ['*642', '*237', '*238', '*245', '*248', '*3333', '*552', '*288', '*433', '*335', '*333', '*442', '*632']) {
    const { p, pos, nrm } = collectPlate(sig);
    const pl = p.plate;
    assert.ok(pl && !pl.round && !pl.hemisphere, `${sig}: non-spherical mirror plate`);
    const N = pl.contour.length;
    const M = 20;
    const dot = (a, b) => {
      const ia = 3 * a, ib = 3 * b;
      return nrm[ia] * nrm[ib] + nrm[ia + 1] * nrm[ib + 1] + nrm[ia + 2] * nrm[ib + 2];
    };
    let worstStepDeg = 0;
    // Check angular normal continuity across rings 4..10 (where radial corner-ray creases were sharpest).
    for (let i = 4; i <= 10; i++) {
      for (let j = 0; j < N; j++) {
        const a = i * N + j, b = i * N + ((j + 1) % N);
        const c = Math.max(-1, Math.min(1, dot(a, b)));
        const deg = (Math.acos(c) * 180) / Math.PI;
        if (deg > worstStepDeg) worstStepDeg = deg;
      }
    }
    assert.ok(worstStepDeg < 5, `${sig}: interior normal jump ${worstStepDeg.toFixed(2)} deg too sharp`);
    for (let k = 0; k < pos.length; k += 3) {
      assert.ok(Number.isFinite(pos[k] + pos[k + 1] + pos[k + 2]), `${sig}: finite vertex`);
      assert.ok(Number.isFinite(nrm[k] + nrm[k + 1] + nrm[k + 2]), `${sig}: finite normal`);
    }
  }
});

test('fitsEqui accepts centered oo domain and falls back to disc when panned off-centre (n-1219-151116, n-1220-112257)', () => {
  const mCentered = decode('k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0');
  startRadialParams(4 * Math.PI, true);
  const ra = radialParam('equi');
  assert.equal(fitsEqui(mCentered, ra), true, `centered oo fits inside equi reach ${ra}`);
  assert.equal(fitsEqui(mCentered, 0), false, 'zero reach disables equi');
  assert.equal(fitsEqui(mCentered, 1.5), false, 'tiny reach falls back to disc');
  // Far-panned view from ep 32776 (n-1219-151116) pushes outer handle past 0.92 * reach.
  const mPanned = decode('k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&v=1_1.46022596_0.6403853633_-0.5748348852');
  assert.equal(fitsEqui(mPanned, ra), false, 'far-panned oo falls back to disc to avoid rim clipping');
});
