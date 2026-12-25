// What the sides of a cut-open tile say (src/open-glue.js, src/open-sheet.js, src/open-straight.js), and how its turns are counted (src/unbend.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { paperOf } from '../src/open-shape.js';
import { inner, openSheet, wayOf } from '../src/open-sheet.js';
import { createUnbend } from '../src/unbend.js';
import { whole } from '../src/in-steps.js';
import { apply } from '../src/three-planes.js';

const figureOf = (name) => paperOf(printedUnfold(makeModel(parseSignature(name)), { inverse: [1, 0, 0, 1] }));

test('a side carries over all that is glued to it, though an edge of no length at its end may be the next side\'s', () => {
  for (const name of ['222', 'o2', '33*23', 'iii']) {
    const { plane } = figureOf(name), { places, tri, border, sides, about } = whole(openSheet(figureOf(name))), of = new Map();
    for (const b of border) if (b.side >= 0) for (let i = 0; i + 1 < b.points.length; i++) of.set(`${b.points[i]},${b.points[i + 1]}`, sides[b.side].g);
    let worst = 0, asked = 0;
    for (const [x, o] of about) {
      const f = Math.floor(x / 3), k = x % 3, a = tri[3 * f + k], b = tri[3 * f + ((k + 1) % 3)], g = of.get(`${a},${b}`);
      if (!g || plane.dist(places[a], places[b]) < 2e-4) continue;
      asked++;
      for (const [p, q] of [[a, o.a], [b, o.b]]) worst = Math.max(worst, plane.dist(places[p], plane.unit(apply(g, places[q]))));
    }
    assert.ok(asked > 20 && worst < 1e-4, `${name}: ${worst} off, of ${asked} edges`);
  }
});

/** A sheet of squares in the plane, each in two triangles: `at(i, j)` says where a point stands closed. */
function sheetOf(N, M, at) {
  const closed = [], open = [], tri = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { open.push(i, j, 0); closed.push(...at(i, j)); }
  for (let j = 0; j + 1 < M; j++) for (let i = 0; i + 1 < N; i++) { const a = j * N + i; tri.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
  return { closed: Float64Array.from(closed), open: Float64Array.from(open), tri: Uint32Array.from(tri) };
}

test('what lies beyond a small pleat in the sheet does not turn all the way round for it', () => {
  // (in five of its rows the sheet goes once round between the points 5 and 8: up and back, down, and on)
  const pleat = { 6: [4.5, 0.866], 7: [4, 0] }, sheet = sheetOf(16, 15, (i, j) => (pleat[i] && j > 4 && j < 10 ? [pleat[i][0], j, pleat[i][1]] : [i, j, 0]));
  const unbend = createUnbend({ ...sheet, root: 2 * 7 * 15 }), half = new Float32Array(sheet.closed.length);
  unbend.at(0.5, half, 1);
  let off = 0;
  for (let k = 0; k < half.length; k += 3) if (sheet.open[k] >= 10) off = Math.max(off, Math.hypot(half[k] - sheet.open[k], half[k + 1] - sheet.open[k + 1], half[k + 2]));
  assert.ok(off < 0.6, `it goes ${off} away on the way`);
});

test('the Klein bottle opens into a triangle: two sides that one glide brings one onto the other are one straight side', () => {
  // (the corners are the middle of the figure's front, and that lay beside the glide's line: the side was bent by six degrees half-way along)
  const { places, border } = whole(openSheet(figureOf('xx'))), at = (i) => places[i], way = (i, j) => [at(j)[0] - at(i)[0], at(j)[1] - at(i)[1]];
  const turns = border.map((b, k) => { const n = border[(k + 1) % border.length], u = way(b.points[0], b.points[b.points.length - 1]), v = way(n.points[0], n.points[n.points.length - 1]); return (Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI; }).sort((x, y) => x - y);
  assert.equal(turns.length, 4);
  assert.ok(turns[0] < 0.1, `it turns by ${turns[0].toFixed(2)} degrees there`);
  assert.ok(turns[1] > 100 && Math.abs(turns[1] + turns[2] + turns[3] - 360) < 0.1, `and by ${turns.slice(1).map((v) => v.toFixed(1)).join(', ')} at its corners`);
});

test('a few triangles that stand alone among those of the other side are counted to it', () => {
  const { tri } = sheetOf(40, 20, (i, j) => [i, j, 0]), m = tri.length / 3, none = function* () {}, mates = whole(inner.matesOf(tri, 800, none));
  const isFront = (f) => tri[3 * f] % 40 >= 20, alone = new Set([2 * (39 * 10 + 5), 2 * (39 * 10 + 30), 2 * (39 * 10 + 30) + 1]), two = [[], []];
  for (let f = 0; f < m; f++) two[isFront(f) !== alone.has(f) ? 0 : 1].push(f);
  const [front, back] = whole(inner.gathered(two, tri, mates, new Map(), () => false, none));
  assert.ok(front.every(isFront) && !back.some(isFront) && front.length + back.length === m);
});

test('no triangle of a tile whose sides were made straight is left without a size, or turned over that was not on the figure', () => {
  const ways = (plane, places, tri) => { const by = [0, 0, 0]; for (let t = 0; t < tri.length; t += 3) by[1 + Math.sign(wayOf(plane, places[tri[t]], places[tri[t + 1]], places[tri[t + 2]]))]++; return by; };
  for (const name of ['xx', 'o33', '33*23', '222f']) {
    const figure = figureOf(name), { plane } = figure, { places, tri } = whole(openSheet(figure)), [down, none, up] = ways(plane, places, tri), was = ways(plane, figure.places, figure.tri);
    assert.equal(none, 0, name);
    assert.ok(Math.min(up, down) <= Math.min(was[0], was[2]), `${name}: ${up} and ${down}, where the figure has ${was[2]} and ${was[0]}`);
  }
});

test('the copy beyond each side lies beside the tile, and not upon it: at the tip of a cross-cap\'s line four edges stand at one place', () => {
  // the share of the tile's triangles whose middle a side's motion lays on another triangle of it
  const upon = ({ plane }, { places, tri }, g) => {
    const flat = places.map(plane.flat), cells = new Map(), key = (x, y) => Math.floor(40 * x) * 1000 + Math.floor(40 * y), off = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let t = 0; t < tri.length; t += 3) { const v = [0, 1, 2].map((k) => flat[tri[t + k]]), lo = [0, 1].map((d) => Math.floor(40 * Math.min(...v.map((q) => q[d])))), hi = [0, 1].map((d) => Math.floor(40 * Math.max(...v.map((q) => q[d])))); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) { const c = x * 1000 + y, l = cells.get(c); if (l) l.push(t); else cells.set(c, [t]); } }
    let on = 0, asked = 0;
    for (let t = 0; t < tri.length; t += 111) {
      const p = plane.flat(plane.unit(apply(g, plane.unit([0, 1, 2].map((k) => places[tri[t]][k] + places[tri[t + 1]][k] + places[tri[t + 2]][k])))));
      asked++;
      if ((cells.get(key(...p)) || []).some((u) => { const [a, b, c] = [0, 1, 2].map((k) => flat[tri[u + k]]), all = off(a, b, c), w = [off(a, b, p), off(b, c, p), off(c, a, p)].map((x) => x / all); return w.every((x) => x > 0.02); })) on++;
    }
    return on / asked;
  };
  for (const [name, many] of [['xxxx', 8], ['xxx', 6], ['2222x', 6]]) {
    const figure = figureOf(name), sheet = whole(openSheet(figure)), { petals, border, sides } = sheet;
    assert.deepEqual([petals, border.length, sides.length], [many, many, many], `${name} falls into a petal and a side for each half of a line, and each point where cuts meet`);
    for (const { g } of sides) assert.equal(upon(figure, sheet, g), 0, name);
  }
  // the cross-cap alone has one side, all round, and what lies beyond a place of it is the place across the globe
  const { border, sides } = whole(openSheet(figureOf('x')));
  assert.deepEqual([border.length, sides.length], [1, 1]);
  sides[0].g.forEach((v, i) => assert.ok(Math.abs(v - (i % 4 ? 0 : -1)) < 1e-6));
});

test('all the cuts begin at one point, and one cut is one side: no tile has a side too short to be seen', () => {
  // (the middle of the front stood on a side of the mesh, and was a point of one of its two triangles alone; and a handle's waist was cut to two points beside each other, one from either side: on oooooo, whose waist is flat on top)
  for (const [name, many] of [['6666666', 14], ['222222322', 10], ['2222222222222', 13], ['33333333333', 22], ['ooii', 16], ['off*', 12], ['oo', 12], ['ooo', 18], ['oooooo', 36]]) {
    const { sides } = whole(openSheet(figureOf(name)));
    assert.equal(sides.length, many, name);
    assert.ok(Math.min(...sides.map((s) => s.length)) > 1, `${name}: the shortest is ${Math.min(...sides.map((s) => s.length))}`);
  }
});
