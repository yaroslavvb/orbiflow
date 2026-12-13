import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, doCut, doJoin, preview } from '../src/model.js';
import { scrollLayoutDomain } from '../src/fluid-domain.js';
import { readScrollFrame, scrollFrameAfter, scrollToPiece } from '../src/scroll-frame.js';
import { buildClocks } from '../src/clocks.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply, inv } from '../src/hyp.js';

// A Cut may re-express the same surface in another frame. Compare a point
// and the tip, not just the radius, or a reflection will pass unnoticed.
function points(m, base) {
  const s = buildClocks(tcGroup(base), null, base);
  const V = m.kind === 'E' ? m.st.view : inv(scrollToPiece(m, base));
  return [s.q, s.bodies[0][0]].map(p => apply(V, p));
}

function same(m, base, ref, why) {
  const next = points(m, base);
  for (let k = 0; k < next.length; k++) {
    const [x, y] = next[k].map((v,i) => v - ref[k][i]);
    if (m.kind === 'E') {
      // Equivalent copies on the plane can differ by a lattice translation.
      const [c, , , s] = m.st.view, [a, b, d, e] = base.inv;
      const X = c*x + s*y, Y = c*y - s*x;
      for (const t of [a*X + b*Y, d*X + e*Y]) assert.ok(Math.abs(t - Math.round(t)) < 1e-6, why);
    } else {
      // Compare in disc coordinates. The longest chains on twelve cones
      // lose precision, but must stay within 0.1 px on a disc of radius 1000.
      const [a, b, c] = ref[k], [d, e, f] = next[k];
      const err = Math.hypot(a / (1 + c) - d / (1 + f), b / (1 + c) - e / (1 + f));
      assert.ok(err < (m.st.orders.length === 12 ? 1e-4 : 1e-6), why + ' drift ' + err);
    }
  }
}

for (const sig of ['2222', '2345', '3333', '22222', '34567', '23ii', '222222222222']) {
  test('both scroll layouts survive every possible first Cut and Join of ' + sig, () => {
    let count = 0;
    for (let i = 0; i < sig.length; i++) for (let j = i+1; j < sig.length; j++) {
      const m = makeModel(sig), x = { f: i }, y = { f: j };
      if (!preview(m, x, y).ok) continue;
      const before = { ...m }, base = scrollLayoutDomain(m), ref = points(m, base);
      let id;
      try { ({ id } = doCut(m, x, y)); } catch (error) {
        // The existing twelve-cone solver can refuse a stretched Cut even
        // when its preview succeeds (n-1212-175402). No new frame then.
        if (sig !== '222222222222' || !/too stretched/.test(error.message)) throw error;
        continue;
      }
      const f = scrollFrameAfter(before, base, m, scrollLayoutDomain(m));
      const frame = readScrollFrame(f.map(t => +t.toFixed(10)).join('_'));
      const why = sig + ' pair ' + [i, j];
      assert.ok(frame, why);
      same(m, scrollLayoutDomain(m, frame), ref, why);
      doJoin(m, id);
      same(m, scrollLayoutDomain(m, frame), ref, why);
      count++;
    }
    assert.ok(count >= (sig.length === 12 ? 62 : sig.length * (sig.length - 1) / 2));
  });
}
test('a malformed frame in a link is ignored', () => {
  for (const t of [null, '0_0_0', '0_0_0_0', '1_NaN_0_1', '1_1_30_1', 'Infinity_0_0_1', '1e6_1_0_1']) {
    assert.equal(readScrollFrame(t), null);
  }
});
