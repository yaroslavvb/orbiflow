// The copies of an open tile stand where the pattern has them, to the last digit (src/open-exact.js). On ∗642∗, whose tile runs out to 5.8 from its middle, the motions
// found from the figure's mesh were good to a millionth, and the copies round a corner did not close any more: each mirror stood there three and four times over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, det, mul, unitPt } from '../src/hyp.js';
import { PLANES } from '../src/three-planes.js';
import { opening } from './_open-helpers.js';

const O = [0, 0, 1], { dist } = PLANES[1];
const restOf = (o) => Array.from({ length: o.copies.count }, (_, i) => o.copies.at(i, 1));

test('what lies over a side of a copy is one of the copies too, whichever way it is come to', () => {
  // (corners, cone points, a mirror that the cut goes through, a cusp, a handle, a cross-cap; the tile of the first reaches the farthest)
  for (const name of ['*642*', 'o*642', 'x*23i', 'o*23i', '2*234', 'oo', '237', 'xxx']) {
    const { o } = opening(name), rest = restOf(o), mids = rest.map((g) => unitPt(apply(g, O)));
    let most = 0, asked = 0;
    for (const g of rest) {
      for (const w of o.ways) {
        const p = unitPt(apply(mul(g, w.g), O));
        // (a corner of ∗642∗'s tile stands 5.8 away, and the copies round it twice as far. Beyond that the numbers themselves are worn)
        if (p[2] > 1500) continue;
        const near = mids.reduce((d, q) => Math.min(d, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]), Infinity), d = Math.acosh(Math.max(1, near));
        asked++;
        // (one of them, or none of them: never another a hair beside it)
        if (d < 0.2) most = Math.max(most, d / (1 + p[2] / 100));
      }
    }
    assert.ok(asked > 20, `${name}: ${asked} asked`);
    assert.ok(most < 2e-5, `${name}: a neighbour stands ${most.toExponential(1)} beside the copy that it is`);
  }
});

test('no copy comes twice', () => {
  // (the pillow with twelve corners: its hexagons' own frames stand so far off that four digits are left of a place told through them. The cross-caps of xxxxx: one had its two sides divided differently)
  for (const name of ['*642*', 'o*23i', 'o**23i', 'x*23i', 'i*i', 'xxx', 'xxxxx', 'ooo', '666666666666']) {
    const { o } = opening(name), rest = restOf(o), p = rest.map((g) => unitPt(apply(g, O)));
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) assert.ok(det(rest[i]) * det(rest[j]) < 0 || dist(p[i], p[j]) > 0.05, `${name}: copies ${j} and ${i} are one`);
  }
});

test('the end of a sheet at the tip of a horn is no mirror, though it is as thin there as a mirror is', () => {
  // (o∗23∞ has mirrors that meet in corners of 2 and 3 and at the cusp: its three lines, one of them come to from both sides of the cut)
  const { o } = opening('o*23i'), lines = o.ways.filter((w) => det(w.g) < 0);
  for (const { g } of lines) {
    const p = unitPt(apply(g, O)), back = unitPt(apply(mul(g, g), O));
    assert.ok(dist(back, O) < 1e-6, `a mirror comes back on itself: ${dist(back, O)}`);
    assert.ok(p[2] > 1.01, 'and its line is not the middle of the tile');
  }
  const on = new Set(o.border.filter((b) => b.mirror >= 0).map((b) => b.mirror));
  assert.ok(on.size === lines.length || on.size === 4, `${on.size} mirrors along the border, ${lines.length} ways over them`);
});

test('a cross-cap gives the tile two sides, each in one part', () => {
  // (its line runs out into a point, where four sides of the cut stand as good as at one place. On xxxx a scrap of one was glued to another there, and the cut went twice along the line)
  for (const [name, many] of [['xxx', 6], ['xxxx', 8], ['xxxxx', 10]]) {
    const { sheet: O } = opening(name).o;
    assert.equal(O.sides.length, many, `${name}: ${O.sides.length} sides`);
    assert.equal(O.border.length, many, `${name}: the border has ${O.border.length} stretches`);
    assert.ok(O.sides.every((s) => s.length > 1), `${name}: ${O.sides.map((s) => s.length.toFixed(2)).join(' ')}`);
  }
});
