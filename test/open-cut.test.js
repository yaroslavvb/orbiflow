// A closed figure cut open (src/open-sheet.js): a figure of one sheet comes in two halves first (src/open-halves.js), and the tile has straight sides (src/open-straight.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { openMesh, openParts, paperOf } from '../src/open-shape.js';
import { inner, openSheet, wayOf } from '../src/open-sheet.js';
import { last } from '../src/open-straight.js';
import { whole } from '../src/in-steps.js';
import { apply, mul } from '../src/three-planes.js';

const figureOf = (name) => paperOf(printedUnfold(makeModel(parseSignature(name)), { inverse: [1, 0, 0, 1] }));
const cut = (name) => { const figure = figureOf(name); return { figure, plane: figure.plane, sheet: whole(openSheet(figure)) }; };
/** How large a sheet is in the pattern, whatever it is cut into: the sum over its triangles, each seen from its first corner. */
const sizeOf = (plane, places, tri) => { let s = 0; for (let t = 0; t < tri.length; t += 3) s += Math.abs(wayOf(plane, places[tri[t]], places[tri[t + 1]], places[tri[t + 2]])) / 2; return s; };
/** The farthest that a point of a glued side lies off the straight way between the side's ends. */
const bentOf = (plane, { places, border }) => Math.max(0, ...border.filter((b) => b.side >= 0).map((b) => { const line = plane.line(places[b.from], places[b.to]); return Math.max(...b.points.map((p) => Math.abs(plane.off(places[p], line)))); }));

test('the Klein bottle falls open in petals, from its front', () => {
  const { plane, sheet, figure } = cut('xx');
  assert.equal(sheet.petals, 4);
  // (one stretch for each side of the tile, and nothing of its border glued to nothing)
  assert.equal(sheet.sides.length, 4);
  assert.deepEqual(sheet.border.map((b) => b.mirror), [-1, -1, -1, -1]);
  assert.ok(sheet.border.every((b) => b.side >= 0));
  // it is all there, once, and all of it one way round
  assert.ok(Math.abs(sizeOf(plane, sheet.places, sheet.tri) - 2) < 2e-3, `${sizeOf(plane, sheet.places, sheet.tri)} of 2`);
  assert.ok(Math.abs(sizeOf(plane, figure.places, figure.tri) - 2) < 2e-3);
  let up = 0, down = 0;
  for (let t = 0; t < sheet.tri.length; t += 3) if (wayOf(plane, ...[0, 1, 2].map((k) => sheet.places[sheet.tri[t + k]])) > 0) up++; else down++;
  assert.equal(Math.min(up, down), 0);
  // the back stays where it is: no triangle near its middle turns by a quarter
  const parts = whole(openParts(figure));
  assert.ok(parts.unbend.jump < 7, `neighbours differ by ${parts.unbend.jump}`);
  assert.ok(parts.unbend.most < 5.3, `a part turns by ${parts.unbend.most}`);
});

test('a band has no middle to be cut from, and opens as it is', () => {
  const { sheet } = cut('*x');
  assert.equal(sheet.petals, 0);
  assert.ok(whole(openParts(figureOf('*x'))).unbend.most < 3.1);
});

test('a tile has straight sides, also where its cut goes over from one piece of the sheet to another', () => {
  for (const name of ['xx', '22x', 'xxx', 'o33', '222f', '33*23', 'o*', '2222', '237']) {
    const { plane, sheet, figure } = cut(name), reach = Math.max(...sheet.border.map((b) => plane.dist(sheet.middle, sheet.places[b.from])));
    assert.ok(bentOf(plane, sheet) < 0.01 * reach, `${name}: ${bentOf(plane, sheet)} of ${reach}, ${last.why}`);
    const all = sizeOf(plane, figure.places, figure.tri), now = sizeOf(plane, sheet.places, sheet.tri);
    assert.ok(Math.abs(now - all) < 4e-3 * all, `${name}: ${now} of ${all}`);
    // each side lies on another: the motion over it carries the points of that one to its own
    for (const b of sheet.border.filter((s) => s.side >= 0)) {
      const { g } = sheet.sides[b.side], ends = [b.from, b.to].map((i) => sheet.places[i]);
      assert.ok(sheet.border.some((o) => o.side >= 0 && [[o.from, o.to], [o.to, o.from]].some((e) => e.every((i, k) => plane.dist(plane.unit(apply(g, sheet.places[i])), ends[k]) < 1e-3))), `${name}: a side is glued to none`);
      assert.ok(sheet.sides.some((o) => { const h = mul(g, o.g); return ends.every((p) => plane.dist(plane.unit(apply(h, p)), p) < 1e-3); }), `${name}: no way back over a side`);
    }
  }
});

test('its points are where they were on the closed figure, and what is one there stays one', () => {
  for (const name of ['xx', 'xxx']) {
    const parts = whole(openParts(figureOf(name))), mesh = openMesh(parts), { sheet, unit } = parts, pos = Float64Array.from(mesh.at(1).pos);
    for (let i = 0; i < pos.length; i++) assert.ok(Math.abs(pos[i] * unit - parts.closed[i]) < 1e-5);
    // (every point of the tile's border stands where the one that it is glued to does)
    const edges = inner.borderOf(sheet.tri, sheet.n), by = new Map(edges.map((e) => [3 * e.f + e.k, e]));
    let off = 0;
    for (const e of edges) { const o = sheet.about.get(3 * e.f + e.k); assert.ok(o && by.has(3 * o.f + o.k)); for (const [i, j] of [[e.a, o.a], [e.b, o.b]]) for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(sheet.closed[3 * i + k] - sheet.closed[3 * j + k])); }
    assert.ok(off < 1e-6, `${name}: ${off} apart`);
  }
});
