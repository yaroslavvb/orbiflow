// horn.test.js — the open end of a plate at a corner at infinity, mouth, sides and length (open-end.js, hornsOf). It was
// a tongue cut off square; then, by his note of Sat 5 Dec 2026, 23:40 ("the Star 2.3 Infinity. The 3D shape is kind of
// ugly, so I need a better rendering of the infinity tip ... in this kind of shape. So update it everywhere else as
// well"), a horn that narrowed to a hair; and since his note of Fri 11 Dec 2026, 20:43 ("Maybe the infinity, instead of,
// drawing a point, it should, just leave them unmet"), two mirrors that come toward each other and never meet.
// What holds over every surface with such a corner (the symmetry, the corners that are alike): test/open-end.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, pose, hornsOf, MOUTH_HALF, HORN_LEN, HORN_HAIR, HORN_STEPS } from '../src/figure.js';
import { HORN_GAP } from '../src/open-end.js';
import { makeModel, parseSignature, cutsOf, piecesOf } from '../src/model.js';

const viewOf = (mm) => ({ orders: mm.st.orders, pieces: piecesOf(mm), cuts: cutsOf(mm) });
const plateOf = (text) => { const mm = makeModel(parseSignature(text)), P = pose(build(viewOf(mm)), viewOf(mm)); return P.pieces.map((p) => p.plate).find(Boolean); };

test('every corner at infinity of a plate has one horn, and a plate with none has none', () => {
  for (const [text, n] of [['*23i', 1], ['*2ii', 2], ['*iii', 3], ['*i', 1], ['*22ii', 2], ['*2222i', 1], ['*237', 0], ['*2223', 0]]) {
    const pl = plateOf(text);
    assert.ok(pl, text + ' is a plate');
    assert.equal(pl.horns.length, n, text);
    assert.equal(pl.cornerPts.filter((c) => c.ideal).length, n, text + ': its corners at infinity');
    for (const c of pl.cornerPts) assert.equal(!!c.tip, !!c.ideal, text + ': a tip for a corner at infinity and for no other');
  }
});

test('a horn stands on its mouth, runs on as the two edges came in, and narrows all the way without ever closing', () => {
  for (const text of ['*23i', '*2ii', '*iii', '*i', '*22ii']) {
    const pl = plateOf(text), N = pl.contour.length;
    for (const hn of pl.horns) {
      const a = pl.contour[hn.gap], b = pl.contour[(hn.gap + 1) % N], rows = hn.rows, at = `${text}, the mouth at ${hn.gap}`;
      // the mouth: the two points the edges leave open, with no mirror between them
      assert.ok(a.ideal && b.ideal && !a.mirror, at);
      assert.ok(Math.abs(hn.half - MOUTH_HALF) < 0.012, `${at}: half as wide as ${MOUTH_HALF} (${hn.half})`);
      assert.equal(rows.length, HORN_STEPS + 1);
      assert.ok(Math.hypot(rows[0].a[0] - a.u, rows[0].a[1] - a.v) < 1e-9 && Math.hypot(rows[0].b[0] - b.u, rows[0].b[1] - b.v) < 1e-9, at + ': it begins at the mouth\'s own two points');
      // it leaves outward, and each mirror runs on into its side with no bend to speak of
      assert.ok(hn.dir[0] * hn.mouth[0] + hn.dir[1] * hn.mouth[1] > 0.8 * Math.hypot(hn.mouth[0], hn.mouth[1]), at + ': outward');
      for (const [edge, before, side] of [[a, pl.contour[(hn.gap + N - 1) % N], 'a'], [b, pl.contour[(hn.gap + 2) % N], 'b']]) {
        const d0 = [edge.u - before.u, edge.v - before.v], d1 = [rows[1][side][0] - edge.u, rows[1][side][1] - edge.v];
        const bend = Math.acos(Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1]) / (Math.hypot(...d0) * Math.hypot(...d1))));
        // (5 degrees: an edge that reaches its mouth still opening a little is not followed outward)
        assert.ok(bend < 0.09, `${at}: side ${side} bends by ${bend.toFixed(3)} at the mouth`);
      }
      // narrower at every step, and never shut: at the end more than HORN_GAP of the mouth is left between the two, and
      // it is closing there more slowly than anywhere before; the mirrors thin to HORN_HAIR, and fade to nothing
      for (let k = 1; k < rows.length; k++) {
        assert.ok(rows[k].half < rows[k - 1].half, `${at}: narrower at step ${k}`);
        assert.ok(rows[k].thin <= rows[k - 1].thin && rows[k].left <= rows[k - 1].left, `${at}: step ${k}`);
        assert.ok(k < 2 || rows[k - 1].half - rows[k].half < rows[k - 2].half - rows[k - 1].half, `${at}: more slowly at step ${k}`);
        assert.ok(Math.abs(Math.hypot(rows[k].a[0] - rows[k].b[0], rows[k].a[1] - rows[k].b[1]) - 2 * rows[k].half) < 1e-9);
      }
      const last = rows[rows.length - 1];
      assert.ok(last.half > HORN_GAP * hn.half && last.half < 0.5 * hn.half, `${at}: open at the end (${(last.half / hn.half).toFixed(4)} of the mouth)`);
      assert.ok(Math.abs(last.thin - HORN_HAIR) < 1e-9 && rows[0].thin === 1 && rows[0].left === 1 && last.left === 0, at);
      assert.ok(Math.abs(Math.hypot(hn.tip[0] - hn.mouth[0], hn.tip[1] - hn.mouth[1]) - HORN_LEN) < 1e-9, at + ': as long as HORN_LEN');
      // the figure's bound holds the tip
      assert.ok(pl.boundR >= Math.hypot(hn.tip[0], hn.tip[1]) - 1e-9, at + ': inside the plate\'s bound');
    }
  }
});

test('a mouth is a gap between two points of a corner at infinity: an open gap of any other kind has no horn', () => {
  const ring = (flags) => flags.map((f, i) => ({ u: Math.cos((i / flags.length) * 2 * Math.PI), v: Math.sin((i / flags.length) * 2 * Math.PI), mirror: true, ...f }));
  const base = Array.from({ length: 12 }, () => ({}));
  assert.equal(hornsOf(ring(base)).length, 0, 'all mirror');
  const funnel = base.map((f, i) => (i === 4 ? { mirror: false, halfFunnel: 0 } : f));
  assert.equal(hornsOf(ring(funnel)).length, 0, 'the mouth of half a funnel');
  const one = base.map((f, i) => (i === 4 ? { mirror: false, ideal: true } : i === 5 ? { ideal: true } : f));
  const hs = hornsOf(ring(one));
  assert.equal(hs.length, 1);
  assert.equal(hs[0].gap, 4);
  const wrap = base.map((f, i) => (i === 11 ? { mirror: false, ideal: true } : i === 0 ? { ideal: true } : f));
  assert.equal(hornsOf(ring(wrap))[0].gap, 11, 'where the contour\'s count starts over');
});
