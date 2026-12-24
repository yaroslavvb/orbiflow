// open-borders.test.js — the border of an open tile (src/open-sheet.js, its sides and its mirrors) and the edges that are drawn along it (src/open-edges.js): his words of
// 23 Dec 2026, "make sure the seams are always visible when unfolding". No stretch of it may be left without one, but where the surface itself runs on for ever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opening, shapeOf } from './_open-helpers.js';
import { AWAY, MIRROR } from '../src/open-edges.js';
import { countOf } from '../src/open-count.js';

/** How many mirrors the tile of each has, counted from corner to corner: a cut that ends in the middle of one makes two of it. */
const WHOLE = { '*632': 3, '*442': 3, '*333': 3, '*2222': 4, '*532': 3, '*22': 2, '*642': 3, '*237': 3, '*2223': 4, 632: 0, 2222: 0, xx: 0, 532: 0, x: 0, 237: 0, o2: 0, 3333: 0, '2*22': [2, 3], '4*3': [1, 2], '22*': [1, 2], '*x': [1, 2] };
/** And of these the border has stretches with no edge, for the surface goes on there: its mirrors, and whether the sheet fades there or ends at the waist of a funnel. */
const RUNS_ON = { '5.': [0, true], '*5.': [2, true], ii: [0, true], '*ii': [2, true], '22i': [0, true], '23i': [0, true], '23f': [0, false], of: [0, false] };

test('every stretch of an open tile\'s border is a side that is glued to another, or a mirror', () => {
  for (const [name, mirrors] of Object.entries(WHOLE)) {
    const { o } = opening(name), left = o.border.filter((b) => b.side < 0 && b.mirror < 0), all = o.border.reduce((s, b) => s + b.length, 0);
    assert.deepEqual(left.map((b) => (b.length / all).toFixed(4)), [], `${name}: so much of its border belongs to neither`);
    const [least, most] = [mirrors].flat().length > 1 ? mirrors : [mirrors, mirrors], n = o.edges.mirrors;
    assert.ok(n >= least && n <= most, `${name}: ${n} mirrors, and not ${least} to ${most}`);
    assert.ok(o.edges.sides > n || !o.border.some((b) => b.side >= 0), `${name}: ${o.edges.sides} sides, ${n} of them mirrors`);
  }
});

test('and has its line: along a mirror as a mirror, along a side with the number of its seam, on the sheet and on its copies', () => {
  for (const name of Object.keys(WHOLE)) {
    const { o } = opening(name), points = o.border.reduce((s, b) => s + b.points.length - 1, 0), { opening: own, flat } = o.edges;
    assert.equal(own.kind.length, points, `${name}: a line for each step of the border`);
    const at = new Map(o.border.flatMap((b) => b.points.slice(0, -1).map((p) => [p, b])));
    own.kind.forEach((kind, i) => { const b = at.get(own.ends[2 * i]); assert.ok(b.mirror >= 0 ? kind === MIRROR : kind !== MIRROR && kind >= 0, `${name}: a line of kind ${kind} along ${b.mirror >= 0 ? 'a mirror' : 'a side'}`); });
    // (each seam is seen from both of its sides: its two are of one colour, or it is one side that is folded onto itself)
    const seams = new Set(own.kind.filter((k) => k !== MIRROR)), of = (list) => new Set(list.kind);
    assert.ok(seams.size <= o.edges.sides - o.edges.mirrors, `${name}: ${seams.size} seams on ${o.edges.sides - o.edges.mirrors} sides`);
    assert.deepEqual([...of(flat)].sort(), [...of(own)].sort(), `${name}: its copies have the same`);
  }
});

test('only where the surface goes on has the border stretches with no line', () => {
  for (const [name, [mirrors, fades]] of Object.entries(RUNS_ON)) {
    const { o } = opening(name), left = o.border.filter((b) => b.side < 0 && b.mirror < 0);
    assert.ok(left.length > 0, `${name}: its border has an end`);
    assert.equal(o.edges.mirrors, mirrors, `${name}: its mirrors`);
    // (where it runs on for ever the sheet has faded to nothing by then: how much of it there is left is told of each of its points)
    assert.equal(!!o.left, fades, `${name}: does it fade?`);
    if (fades) for (const b of left) { const most = Math.max(...b.points.map((p) => o.left[p])); assert.ok(most < 0.05, `${name}: at an end with no line ${most.toFixed(2)} of the sheet is left`); }
  }
});

test('what is counted of an opening: its sides and its mirrors, the copies that are out, and how far their edges go', () => {
  const kaleidoscope = countOf(shapeOf(opening('*632').model), 0, 1);
  assert.deepEqual([kaleidoscope.sides, kaleidoscope.mirrors], [3, 3]);
  // (how far they go is told of the disc alone. Round a cusp the copies run out to the rim, and only the first ones have edges)
  const FAR = { oo: [0.99, 0.99], 3333: [0.99, 0.99], '23i': [0.99, 0.7], 532: [0, 0], 632: [0, 0] };
  for (const [name, [far, near]] of Object.entries(FAR)) {
    const s = shapeOf(opening(name).model), at = (t, tile) => countOf(s, t, tile), [figure, tile, some, end] = [at(1, 0), at(0, 0), at(0, 0.4), at(0, 1)];
    for (const c of [figure, tile, some, end]) assert.equal(c.bad, 0, `${name}: a point that is no number`);
    assert.deepEqual([figure.shown, tile.shown], [0, 0], `${name}: no copy is out before the tile is`);
    assert.ok(some.shown > 1 && some.shown < end.copies, `${name}: ${some.shown} of ${end.copies} are out in between`);
    assert.equal(end.shown, end.copies, `${name}: all of them at the end`);
    assert.ok(end.layers >= 1 && some.layer >= 1 && some.layer <= end.layers, `${name}: layer ${some.layer} of ${end.layers}`);
    const { outlines: o } = end;
    assert.ok(o.n > 0 && o.n <= o.of && o.far >= far && o.far <= 1 && o.near >= near && o.near <= o.far, `${name}: ${o.n} of ${o.of} edges, out to ${o.far.toFixed(3)} at the best and ${o.near.toFixed(3)} at the worst`);
    assert.equal(o.whole, name !== '23i', `${name}: is every edge of every copy there?`);
  }
  assert.ok(AWAY[0] === 1 && AWAY.every((v, i) => !i || v <= AWAY[i - 1]), 'those of the copies further off are fainter');
});
