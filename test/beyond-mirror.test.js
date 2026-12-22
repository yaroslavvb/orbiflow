import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, pan, settle, encode, decode, viewToken } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { tileHere } from '../src/tile-locate.js';
import { tileOf } from '../src/pane.js';
import { apply, det, dist } from '../src/hyp.js';

// His report, Mon 30 Nov 2026, on oo* with long cuts: "scrolled diagonally, a couple of swipes, and everything
// disappeared ... I just get a blank Poincaré pattern" (the address had v=0_0_NaN_NaN). Beyond a mirror's line the
// middle of the picture lies in a mirror image of the surface; the page stood on plain tiles only, was left behind
// there, and lost the picture. Now it stands on the image.

const marks = (m, R = 4) => { const sc = scene(m, R); return sc.cones.map((c) => ['f' + c.f, c.p]).concat(sc.rows.map((r) => ['c' + r.c + (r.s ? '+' : '-'), r.p])); };

test('slid across a mirror and on, step after step, the page keeps standing under the middle: on a mirror image there, the view turned over', () => {
  for (const text of ['333*', 'oo*', '33*23', 'k=oo%2A&p=aBd.dce.eAb&c=2_0.387_1_o0/2_-0.314_2_o1/3.3_0_3_m0/8.67409_0.25_4/6.77904_0.25_0']) {
    const m = text.startsWith('k=') ? decode(text) : makeModel(parseSignature(text));
    let flips = 0, last = det(m.st.view) > 0, turned = 0;
    for (let step = 0; step < 90; step++) {
      // (as six long swipes go: the same way for a while, then another)
      const a = 0.7 + 1.9 * Math.floor(step / 15);
      pan(m, [0, 0], [0.24 * Math.cos(a), 0.24 * Math.sin(a)]);
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (!(c[2] < Math.cosh(2.2))) settle(m);
      assert.ok(m.st.view.every(Number.isFinite), `${text} step ${step}: the view is numbers`);
      assert.ok(Math.acosh(Math.max(1, m.st.view[8])) < 9.5, `${text} step ${step}: the page stands within reach of the middle (${Math.acosh(m.st.view[8]).toFixed(1)})`);
      assert.ok(tileHere(m.geo), `${text} step ${step}: a tile under the middle`);
      const now = det(m.st.view) > 0;
      if (now !== last) flips++;
      if (!now) turned++;
      last = now;
      if (step % 9 === 4) {
        assert.ok(marks(m).length >= 6, `${text} step ${step}: the pattern is there (${marks(m).length} marks within 4)`);
        // the address keeps the place, the turn of the plane with it
        const back = decode(encode(m) + '&v=' + viewToken(m));
        assert.equal(det(back.st.view) > 0, now, `${text} step ${step}: the address says whether the plane is turned over`);
        const A = marks(m, 3), B = marks(back, 3);
        assert.equal(A.length, B.length, `${text} step ${step}`);
        for (const [k, p] of A) assert.ok(B.some(([kb, q]) => kb === k && dist(p, q) < 5e-5), `${text} step ${step}: ${k} is where it was`);
      }
    }
    assert.ok(flips >= 1 && turned >= 3, `${text}: the walk went beyond a mirror (${flips} crossings, ${turned} steps on an image)`);
  }
});

test('standing on a mirror image, the pane still has its tile and a Cut still leaves the pattern where it is', () => {
  for (const text of ['333*', '2223*']) {
    const m = makeModel(parseSignature(text));
    // slide until the page stands on an image
    for (let step = 0; step < 60 && det(m.st.view) > 0; step++) { pan(m, [0, 0], [0.2, 0.11]); settle(m); }
    assert.ok(det(m.st.view) < 0, text + ': standing on a mirror image');
    const T = tileOf(m);
    assert.ok(T && T.n >= 6, text + ': the pane\'s tile');
    const before = marks(m, 3.4), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (!open) continue;
    doCut(m, open.ends[0], open.ends[1]);
    const after = marks(m, 3.4);
    assert.equal(after.length, before.length, text);
    for (const [k, p] of before) assert.ok(after.some(([kb, q]) => kb === k && dist(p, q) < 1e-6), `${text}: ${k} has not moved at the Cut`);
    assert.ok(tileOf(m), text + ': and the tile after it');
    assert.ok(cutsOf(m).length >= 2 && featuresOf(m).length >= 4);
  }
});
