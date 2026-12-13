// The raw camera frame need not be unique on a cylinder. Compare points through
// the same nearest-copy map as Jets, and the normal of the visible waist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, makeModel, parseSignature, shift, setLen, funnelDepth, viewToken, FUNNEL_DEPTH_MAX } from '../src/model.js';
import { apply, inv, mul, tx, ty, rot, fromDisc, toDisc, ORIGIN } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix, picToDomBefore } from '../src/fluid-domain.js';
import { funnelDragStep } from '../src/page-views.js';
import { scene } from '../src/pattern.js';
import { precoded } from '../tools/jets-list.mjs';

const tubes = ['ff', 'f*', 'fx'];
const probes = [[0, 0], [0.6, 0], [0, 0.6]].map(p => fromDisc(...p));

test('a long drag follows the same length step in every copy of a tube', () => {
  for (const sig of tubes) for (const length of [0.6, 2.4, 7]) {
    const m = makeModel(sig);
    setLen(m, 1, length);
    const d = buildFluidDomain(m), A = mul(rot(-0.49), ty(0.6));
    const S = mul(mul(A, tx(0.03)), inv(A));
    shift(m, A);
    let prev = picToDomMatrix(m, d);
    for (let i = 1; i <= 720; i++) {
      shift(m, S);
      const now = picToDomMatrix(m, d), before = picToDomBefore(now, prev, d);
      const label = `${sig}, length ${length}, step ${i}`;
      assert.ok(before, label);
      const back = mul(inv(before.M), now.M);
      for (const p of probes) {
        const a = toDisc(apply(back, p)), b = toDisc(apply(inv(S), p));
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2e-4, label);
      }
      assert.ok(Math.abs(funnelDepth(m) - 0.6) < 1e-4, label);
      prev = now;
    }
  }
});

test('both old addresses of the ff drag reopen on the same waist, with room for the next drag', () => {
  for (const v of ['0_-1.3688174866_8.3488157344_0.0002937624', '0_-0.4523166852_12.0017559755_-0.0000142099']) {
    const [, phi, d, a] = v.split('_').map(Number), raw = mul(mul(rot(phi), tx(d)), rot(a));
    for (const sig of tubes) {
      const key = `#k=${sig}&c=2.4_0_1&print=jets&visc=0&v=`;
      const m = decode(key + v), V = m.st.view;
      for (const i of [1, 4, 7]) assert.ok(Math.abs(V[i] - raw[i]) < 1e-8, sig + ' keeps the waist normal');
      assert.ok(V[8] < Math.cosh(2.4), sig + ' uses a nearby copy');
      const again = decode(key + viewToken(m)).st.view;
      assert.ok(V.every((x, i) => Math.abs(x - again[i]) < 1e-8), sig + ' survives share/reopen');
    }
  }
});

test('a diagonal drag against the depth limit slides along every open cuff', () => {
  const signatures = new Set([...precoded().filter(s => parseSignature(s).funnels), ...tubes, 'i2ff', '33ff']);
  const slide = (a, d) => mul(mul(rot(a), tx(d)), rot(-a));
  for (const sig of signatures) {
    const m = makeModel(sig);
    const { n } = scene(m, 6).funnels.sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]))[0];
    const phi = Math.atan2(n[1], n[0]);
    shift(m, slide(phi, FUNNEL_DEPTH_MAX - Math.asinh(n[2])));
    const inward = { S: slide(phi, -0.06) };
    assert.equal(funnelDragStep(m, inward, ORIGIN), inward, sig + ' is free to return');
    // A free disc, both aims of the disc, and a tilted upper half-plane.
    for (const angle of [null, 0, Math.PI, 1.3]) for (const sign of [-1, 1]) {
      const a = phi + sign * 0.85, S = slide(a, 0.08);
      const step = funnelDragStep(m, { S }, ORIGIN, angle);
      const at = apply(inv(step.S), ORIGIN);
      const along = at[0] * Math.sin(phi) - at[1] * Math.cos(phi);
      assert.ok(sign * along > 0.05, sig + ' keeps the motion along the cuff');
      shift(m, step.S);
      assert.ok(Math.abs(funnelDepth(m) - FUNNEL_DEPTH_MAX) < 1e-8, sig + ' holds the limit');
      shift(m, inv(step.S));
    }
  }
});
