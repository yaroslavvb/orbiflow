// The copies of an open tile stand where the pattern has them, to the last digit (src/open-exact.js). On ∗642∗, whose tile runs out to 5.8 from its middle, the motions
// found from the figure's mesh were good to a millionth, and the copies round a corner did not close any more: each mirror stood there three and four times over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, det, mul, unitPt } from '../src/hyp.js';
import { PLANES } from '../src/three-planes.js';
import { cutsOf, makeModel, parseSignature, setLen, setTw, settle, shift } from '../src/model.js';
import { rot, tx } from '../src/hyp.js';
import { wornShape } from '../src/skin-sheet.js';
import { openedOf, opening, shapeOf } from './_open-helpers.js';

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

/** Of so many places of the plane by lot, out to where the copies cover it, how many lie on none of them and how many on two. */
function covered(o, n = 150) {
  const { plane, ring, reach } = o, rest = restOf(o), far = Math.min(4.5, o.copies.cover(1)), back = rest.map((g) => ({ mid: plane.unit(apply(g, O)), g: plane.inv(g) }));
  const within = ([x, y, z]) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j], ay = a[1] / a[2], by = b[1] / b[2], py = y / z; if ((ay > py) !== (by > py) && x / z < ((b[0] / b[2] - a[0] / a[2]) * (py - ay)) / (by - ay) + a[0] / a[2]) odd = !odd; } return odd; };
  let seed = 7, none = 0, two = 0;
  const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < n; k++) {
    const r = far * Math.sqrt(lot()), a = 2 * Math.PI * lot(), p = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)], on = back.filter((b) => plane.dist(b.mid, p) < reach + 1e-6 && within(apply(b.g, p))).length;
    if (!on) none++; else if (on > 1) two++;
  }
  return { none, two, far };
}

test('with one Length near its end beside a short one every place is on one copy', () => {
  // (a motion was known again by the middle of a hexagon that stands three and a half from where it was found, and by then it was a tenth beside itself: every copy came twice, the tile itself too)
  for (const name of ['***', 'oo', 'xxx', '*22*']) {
    const m = makeModel(parseSignature(name));
    cutsOf(m).forEach((c, i) => { setLen(m, c.id, [7, 0.6][i % 2]); if (c.hasTwist !== false) setTw(m, c.id, 0.3); });
    const { none, two, far } = covered(openedOf(m).o);
    // (the pattern of ∗22∗ holds to a few parts in ten thousand at that Length, and its tile is a thread)
    assert.ok(far > 2 && none + two <= (name === '*22*' ? 9 : 3), `${name}, out to ${far.toFixed(1)}: ${none} of 150 on none, ${two} on two`);
  }
});

test('a mirror with a cusp and one corner more has no side at the tip of the horn', () => {
  for (const name of ['o*i2', 'o*i3', 'oi*i3']) {
    const { none, two } = covered(opening(name).o);
    assert.ok(none + two <= 3, `${name}: ${none} of 150 on none, ${two} on two`);
  }
});

test('the opening is the same one wherever the hand has left the Pattern', () => {
  // (a drag that ends over another pair of pants has the model stand on that. The figure's ends were numbered from there on, it was cut anew, and the opening that had been made was another figure's: Unfold
  // showed nothing at all on o33, oof, oooo and six more of the catalogue)
  for (const name of ['o33', 'oof', 'oooo', 'oii', 'o**']) {
    const m = makeModel(parseSignature(name)), { tri } = wornShape(m).mesh.at(1), roots = new Set([m.st.root]);
    assert.ok(shapeOf(m), name);
    for (let k = 0; k < 40 && roots.size < 2; k++) { shift(m, mul(rot(0.4 * k), mul(tx(0.8), rot(-0.4 * k)))); settle(m); roots.add(m.st.root); }
    assert.ok(roots.size > 1, `${name}: the Pattern stands on another pair of pants`);
    assert.equal(wornShape(m).mesh.at(1).tri, tri, `${name}: the same figure`);
    assert.ok(shapeOf(m)?.copies.count > 1, `${name}: and it opens`);
  }
});
