// A weave from copy to copy of a surface's tile (src/weave-copies.js), and the opening that goes by it. His ask of Wed 23 Dec 2026: "patterns are consistent". Until Thu 24 Dec all the copies that a flat
// or a round tile sends out wore the tile's own colours, broken strands where they met, and the whole was coloured anew at one stroke as they had come.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { weaveKeeps } from '../src/weave-copies.js';
import { linesOf, weave } from '../src/weave.js';
import { WEAVE } from '../src/flat-weave.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';
import { openedOf, shapeOf } from './_open-helpers.js';

const modelOf = (sig) => makeModel(parseSignature(sig));
const numbers = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/**
 * What the pattern itself has at a place: of the flat ones by the lines that the Pattern draws, the first over all; of the round ones by the bands and what is told of their crossings, and
 * `runs` is the axis of the band that is seen there (two of one colour may cross). null: at a crossing of three.
 */
function inkOf(model) {
  const W = weave(model, null, WEAVE);
  if (model.kind === 'E') {
    const lines = linesOf({ ...model, st: { ...model.st, view: I3 } }, W, null, 9);
    return ([x, y]) => ({ color: lines.find(({ p, t, half, a, b }) => {
      const [u, v] = t, l = Math.hypot(u, v), along = (q) => (q[0] * u + q[1] * v) / l, at = (x * u + y * v) / l;
      return Math.abs((x - p[0]) * v - (y - p[1]) * u) < half * l && (!a || (at - along(a)) * (at - along(b)) < 0);
    })?.color ?? '' });
  }
  return (p) => {
    const on = W.bands.filter(({ n, half }) => Math.abs(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) < Math.sin(half));
    if (on.length > 2) return null;
    const top = on.length < 2 ? on[0] : W.bands[W.crossings.find(({ a, b }) => on.some((o) => o.index === a) && on.some((o) => o.index === b)).over];
    return { color: top?.color ?? '', runs: top?.n };
  };
}
const sameInk = (G, a, b) => a.color === b.color && (!a.runs || Math.abs(apply(G, a.runs).reduce((s, x, i) => s + x * b.runs[i], 0)) > 1 - 1e-6);
const somewhere = (model, next) => {
  if (model.kind === 'E') return [3 * next() - 1.5, 3 * next() - 1.5, 1];
  for (;;) { const v = [0, 1, 2].map(() => 2 * next() - 1), l = Math.hypot(...v); if (l > 0.1 && l < 1) return v.map((x) => x / l); }
};

test('a motion keeps the Kagome where the pattern has the same colours before it and after it', () => {
  let kept = 0, not = 0;
  for (const sig of ['442', '632', '333', '∗442', '4∗2', '∗632', '3∗3', '22∗', '22x', '2∗22', '∗x', 'xx', '22∞', '2∗∞', '∗22∞', '532', '432', '332', '∗332', '3∗2', '2∗2', '2∗3', 'x', '3x']) {
    const model = modelOf(sig), shape = shapeOf(model), open = openedOf(model).o, keeps = weaveKeeps(model), ink = inkOf(model), next = numbers(7);
    const W = weave(model, null, WEAVE), near = (p, by) => { const v = p.map((x) => x + by * (2 * next() - 1)), l = Math.hypot(...v); return v.map((x) => x / l); };
    // (on the globe up to four bands cross in one place, and which lies over which is seen beside it)
    const places = [...Array.from({ length: 160 }, () => somewhere(model, next)), ...(W.crossings ?? []).flatMap(({ p }) => Array.from({ length: 24 }, () => near(p, 2 * W.half)))];
    for (const g of [...open.ways.map((w) => w.g), ...open.steps.slice(0, 6)]) {
      const G = mul(mul(shape.home, g), shape.from), other = places.filter((p) => { const a = ink(p), b = ink(apply(G, p)); return a && b && !sameInk(G, a, b); }).length;
      // (a place right at a strand's edge may fall on either side of it)
      assert.equal(keeps(G), other <= 2, `${sig}: ${other} of ${places.length} places look otherwise, and the motion is said to ${keeps(G) ? 'keep' : 'change'} the weave`);
      if (keeps(G)) kept++; else not++;
    }
  }
  assert.ok(kept > 60 && not > 60, `${kept} that keep it and ${not} that do not were tried`);
});

test('where a copy of the tile has the weave in other colours the opening says so, and the tile goes to the copy that has least to go, whatever that has', () => {
  for (const [sig, one] of [['442', false], ['xx', false], ['3∗3', false], ['532', false], ['x', true], ['2∗2', false], ['22x', true], ['22∞', true], ['∗237', true], ['oo', true]]) {
    const model = modelOf(sig), keeps = weaveKeeps(model);
    assert.equal(keeps === null, model.kind === 'H', sig);
    for (const a of [0, 1.1, 2.3]) {
      // (as he may have turned the pattern: another copy lies nearest then)
      const c = Math.cos(a), s = Math.sin(a), turned = { ...model, st: { ...model.st, view: mul([c, -s, 0, s, c, 0, 0, 0, 1], model.st.view) } };
      const shape = shapeOf(turned, 1, keeps ?? true), plane = PLANES[shape.kappa], onto = mul(plane.inv(turned.st.view), shape.near);
      assert.equal(shape.alike(), one, sig);
      if (!keeps) continue;
      // (it goes no way round for its colours: they have gone over to the Pattern's by then, and it has those of the place that it comes to: torus-print.js)
      const free = shapeOf(turned, 1, true);
      assert.ok(shape.near.every((v, i) => Math.abs(v - free.near[i]) < 1e-9), `${sig}: turned by ${a}, the tile goes farther than it would with a print that is the same everywhere`);
      if (!one) assert.ok(shape.home.every((v, i) => Math.abs(v - onto[i]) < 1e-9), `${sig}: turned by ${a}, it is told as another copy than the one that it comes to lie on`);
    }
  }
});
