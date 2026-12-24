// The one tile that a closed figure is cut into (src/open-sheet.js), for surfaces of every kind: it is one piece with one border round it, as large as the surface is by its name, all of it the
// same way up, and what is glued of its border is glued to its border. (Its straight sides and its petals: open-cut.test.js. The lines on it: open-borders.test.js. Its copies: open-tiling.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { paperOf } from '../src/open-shape.js';
import { openSheet, wayOf } from '../src/open-sheet.js';
import { apply } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';

/** Handles, balls with cone points, cross-caps, plates, hats and pouches, a crown, a cusp, corners at infinity; the hyperbolic plane, the plane and the globe; and how far off the size may be (a horn is cut off before its tip, and a side is made straight). */
const NAMES = [['oo'], ['o2'], ['o*2'], ['2223'], ['237'], ['xxx'], ['22x'], ['*642'], ['*2223'], ['3*4'], ['33*23'], ['23*'], ['iii', 0.03], ['*23i', 0.03], ['xx'], ['*x'], ['632'], ['4*2'], ['*333'], ['22*'], ['532'], ['*532'], ['3*2'], ['x'], ['2x'], ['5*']];
/** What is left of the whole sphere's two in a signature, feature by feature (Conway's cost). */
const left = ({ orders = [], mirrors = [], handles = 0, cross = 0 }) => 2 - 2 * handles - cross - orders.reduce((s, n) => s + 1 - 1 / n, 0) - mirrors.reduce((s, corners) => s + 1 + corners.reduce((q, n) => q + (1 - 1 / n) / 2, 0), 0);

test('one tile: in one piece, with one border, as large as the surface by its name, and the same way up all over', () => {
  for (const [name, off = 0.01] of NAMES) {
    const model = makeModel(parseSignature(name)), figure = paperOf(printedUnfold(model, { inverse: [1, 0, 0, 1] })), { plane } = figure, { places, tri, border, sides, mirrors } = whole(openSheet(figure));
    // in one piece, and no edge has more than two triangles
    const faces = new Map(), up = Int32Array.from(places, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, used = new Set(tri);
    for (let t = 0; t < tri.length; t++) { const a = tri[t], b = tri[t % 3 === 2 ? t - 2 : t + 1], key = a < b ? `${a},${b}` : `${b},${a}`; faces.set(key, (faces.get(key) || 0) + 1); up[find(a)] = find(b); }
    assert.equal(new Set([...used].map(find)).size, 1, `${name}: in one piece`);
    assert.ok(Math.max(...faces.values()) === 2, `${name}: an edge with ${Math.max(...faces.values())} triangles`);
    // a disc by Euler's count, and what it tells of its border is all of that, once
    assert.equal(used.size - faces.size + tri.length / 3, 1, `${name}: points − edges + triangles`);
    const rim = [...faces].filter(([, n]) => n === 1).map(([key]) => key), told = border.flatMap(({ points }) => points.slice(1).map((p, i) => [points[i], p])).filter(([a, b]) => a !== b).map(([a, b]) => (a < b ? `${a},${b}` : `${b},${a}`));
    assert.deepEqual(told.sort(), rim.sort(), `${name}: its border`);
    // as large as the surface, and none of it turned over
    let size = 0, over = 0, none = 0;
    for (let t = 0; t < tri.length; t += 3) { const way = wayOf(plane, places[tri[t]], places[tri[t + 1]], places[tri[t + 2]]); size += way / 2; if (way < 0) over++; else if (!way) none++; }
    if (size < 0) { size = -size; over = tri.length / 3 - over - none; }
    assert.deepEqual([over, none], [0, 0], `${name}: triangles turned over, and with no size`);
    // (a surface of the plane has no size of its own: the model's view gives it one)
    const own = 2 * Math.PI * Math.abs(left(parseSignature(name)));
    if (plane.kappa) assert.ok(Math.abs(size / own - 1) < off, `${name}: ${size.toFixed(4)} of ${own.toFixed(4)}`);
    // what is glued is glued to its border: over each side lies the tile again, on the other side of that line, and a side as long leads back
    for (const { g, length } of sides) assert.ok(sides.some((o) => Math.abs(o.length - length) < 1e-6 && [[0.2, 0.1], [-0.1, 0.3]].every(([x, y]) => { const p = plane.unit([x, y, 1]); return plane.dist(plane.unit(apply(g, plane.unit(apply(o.g, p)))), p) < 1e-3; })), `${name}: no way back over a side`);
    for (const { g } of mirrors) for (const [x, y] of [[0.2, 0.1], [-0.1, 0.3]]) { const p = plane.unit([x, y, 1]); assert.ok(plane.dist(plane.unit(apply(g, plane.unit(apply(g, p)))), p) < 1e-3, `${name}: a mirror that does not turn back`); }
  }
});
