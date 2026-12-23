// The printed pillow of a hyperbolic sphere with cone points, whatever the name (src/hyp-pillow-domain.js). The page asks for
// it as a name is typed. From Sun 20 to Tue 22 Dec 2026 that froze the tab on 45 of the 106 triangle names of orders 2 to 9,
// his 777, 888 and 999 among them, and handed Unfold's 237 a cell its commas were not fitted to (Hub #507).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { hypPillowDomain } from '../src/hyp-pillow-domain.js';
import { printedShape } from '../src/printed-shapes.js';
import { buildUnfoldHyp } from '../src/unfold-hyp.js';
import { buildOrbifold, define } from '../src/vendor/folding/hyperbolic/orbifolds.js';
import { tangentialPolygon } from '../src/vendor/folding/hyperbolic/kaleido.js';
import { buildDomain } from '../src/vendor/folding/hyperbolic/domain.js';
import { dist, form } from '../src/vendor/folding/hyperbolic/h2.js';
import { marksOf, commaDiscs } from '../src/vendor/folding/hyperbolic/print.js';

const nameOf = (o) => o.join(o.some((m) => m > 9) ? '.' : '');
const hyperbolic = (o) => o.reduce((s, m) => s + 1 / m, 0) < o.length - 2 - 1e-9;
/** The names of three cone points whose orders are out of `list`. */
const triples = (list) => list.flatMap((a) => list.flatMap((b) => list.map((c) => [a, b, c]))).filter(([a, b, c]) => a <= b && b <= c && hyperbolic([a, b, c]));
const pillowOf = (orders) => hypPillowDomain(makeModel(nameOf(orders)));

/** A tile's shape, wherever it lies: how far its corners are from the seed, and how long its sides are. */
const shapeOf = (D) => [D.verts.map((v) => dist(D.seed, v)), D.verts.map((v, i) => dist(v, D.verts[(i + 1) % D.verts.length]))].map((l) => l.sort((a, b) => a - b));
const alike = (a, b, tol) => a.every((l, i) => l.length === b[i].length && l.every((x, j) => Math.abs(x - b[i][j]) < tol));

/** What a pillow must be: made from no more cells than its own, their neighbours and theirs, with the surface's area, folded into numbers. */
function assertPillow(orders) {
  const name = nameOf(orders), d = pillowOf(orders), k = orders.length;
  assert.ok(d, `${name} has a pillow`);
  const { O, D, mesh, fold } = d.base;
  const cells = O.K.cellsNear([0, 0, 1], 60).length;
  assert.ok(cells <= 1 + k * k, `${name}: ${cells} cells looked through`);
  assert.ok(Math.abs(D.area - O.area) < 1e-7, `${name}: a tile of the area ${D.area}, the surface has ${O.area}`);
  const pos = fold.fill(1, new Float32Array(3 * mesh.n)), uv = d.uv();
  assert.ok(mesh.n < 65536 && pos.every(Number.isFinite), `${name}: ${mesh.n} points, each a number`);
  for (let i = 0; i < uv.length; i += 2) assert.ok(Math.hypot(uv[i], uv[i + 1]) < 1, `${name}: a point of the print outside the disc`);
  return d;
}

test('every name of three cone points of orders 2 to 9 has its pillow, from ten cells at most', () => {
  const names = triples([2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(names.length, 106);
  for (const orders of names) {
    const { D } = assertPillow(orders).base;
    // (the tile that a search of every cell in reach finds: these cells are small enough for it to end)
    const whole = buildOrbifold(define('every cell ' + nameOf(orders), 'pillow', () => tangentialPolygon(orders), [1, 1, 1]));
    assert.ok(whole.K.cellsNear([0, 0, 1], 4).length > 10, 'that search looks farther');
    assert.ok(alike(shapeOf(D), shapeOf(buildDomain(whole, whole.seedOf())), 1e-6), `${nameOf(orders)}: the tile of a search of every cell`);
  }
});

test('so has every name with orders to 99, and with more cone points', () => {
  const G = [2, 3, 9, 10, 30, 99];
  for (const orders of triples(G)) if (orders[2] > 9) assertPillow(orders);
  for (const m of [4, 9, 10, 20, 50, 99]) assertPillow([2, 2, 2, m]);
  for (const orders of [[9, 9, 9, 9], [99, 99, 99, 99], [3, 3, 3, 5], [2, 3, 4, 99, 5], Array(8).fill(7), Array(13).fill(2)]) assertPillow(orders);
  assert.equal(printedShape(makeModel('2.3.30')), 'hyp-pillow');
});

test('the pillow of 237 and the sheet that Unfold cuts are two cells, and Unfold has the one its commas were fitted to', () => {
  // (the pillow first, as the page asks for it: Unfold was handed what stood under the name)
  const pillow = pillowOf([2, 3, 7]).base, { O, D } = buildUnfoldHyp('h:2.3.7').hyp;
  assert.notEqual(O, pillow.O);
  assert.deepEqual(O.K.orders, [7, 2, 3]);
  const marks = marksOf(O);
  assert.equal(marks.length, 2);
  for (const m of marks) for (const c of commaDiscs(m, 48)) for (const e of D.edges) {
    assert.ok(Math.asinh(form(c.c, e.normal)) - c.R > 1e-3, 'a comma runs over a side of the tile, into its own image');
  }
});

test('how full a pillow is goes by the surface\'s name', () => {
  for (const [name, plump] of [['237', 0.85], ['2223', 0.5], ['238', 0.56], ['777', 0.56]]) assert.equal(hypPillowDomain(makeModel(name)).base.fold.plump, plump, name);
});
