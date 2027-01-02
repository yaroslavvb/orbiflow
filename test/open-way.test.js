// The way of a figure that opens (src/open-unfold.js, unbend.js): from the closed figure as it stands to its tile as that lies in the Pattern. One way for every
// surface since Thu 24 Dec 2026. What each of the old folds was held to (test/double-mesh.test.js, handle-shape.test.js, printed-unfold.test.js) is held here of
// surfaces of every kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, rot } from '../src/hyp.js';
import { seenFar } from '../src/disc-pole.js';
import { clearOf, printFrame, printedUnfold } from '../src/printed-unfold.js';
import { printedHullCamera, standing } from '../src/gl3-printed.js';
import { whole } from '../src/in-steps.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { HOME_EYE } from '../src/round-plate.js';
import { axesOf, fromAxes, qconj, qmul, viewOf } from '../src/turn.js';
import { makeModel } from '../src/model.js';
import { CELL, opening, openedOf, shapeOf } from './_open-helpers.js';

/** Balls with cone points, plates, a hat, handles, a cross-cap; bent, flat and round. */
const NAMES = ['oo', '3333', '2223', '632', '2222', 'o2', 'xxx', '*333', '4*3', '532', '3*2', 'x'];
const at = (o, t) => Float64Array.from(o.mesh.at(t).pos);
/** Twice a triangle of the mesh, as a vector. */
function faceOf(P, tri, i) {
  const [a, b, c] = [3 * tri[i], 3 * tri[i + 1], 3 * tri[i + 2]], u = [0, 1, 2].map((d) => P[b + d] - P[a + d]), v = [0, 1, 2].map((d) => P[c + d] - P[a + d]);
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
const areasOf = (P, tri) => Array.from({ length: tri.length / 3 }, (_, i) => Math.hypot(...faceOf(P, tri, 3 * i)) / 2);
const sum = (l) => l.reduce((s, v) => s + v, 0);
/** What a mesh holds: more than nothing where its triangles face out. */
const holds = (P, tri) => { let v = 0; for (let i = 0; i < tri.length; i += 3) { const f = faceOf(P, tri, i), a = 3 * tri[i]; v += P[a] * f[0] + P[a + 1] * f[1] + P[a + 2] * f[2]; } return v / 6; };

test('shut it is the closed figure, and open it is its tile, with the outside or the inside up all over', () => {
  for (const name of NAMES) {
    const { model, o } = opening(name), w = printedUnfold(model, CELL), closed = w.mesh.at(1), shut = at(o, 1), open = at(o, 0), { side } = shapeOf(model), { kappa } = o.plane;
    const has = sum(areasOf(shut, o.tri)) * (o.unit * (w.radius ?? 1)) ** 2, was = sum(areasOf(Float64Array.from(closed.pos), closed.tri));
    assert.ok(Math.abs(has / was - 1) < 2e-3, `${name}: ${has.toFixed(4)} of surface, and the closed figure has ${was.toFixed(4)}`);
    assert.equal(holds(shut, o.tri) > 0, side === 1, `${name}: which side of its triangles is out`);
    let over = 0;
    for (let i = 0; i < o.tri.length; i += 3) if (faceOf(open, o.tri, i)[2] < -1e-9) over++;
    assert.ok(over < 2e-3 * (o.tri.length / 3), `${name}: ${over} triangles lie face down`);
    // the places of its tile, as large as the picture has them when the first copy sets off: the flat sheet in the picture's plane, a part of the globe on the globe
    const grown = o.copies.grown ? o.copies.grown(0) : shapeOf(model).camera(0)[0] / Math.cos(shapeOf(model).turn);
    for (let i = 0; i < o.n; i += 7) {
      const u = o.uv[2 * i], v = o.uv[2 * i + 1], k = kappa < 0 ? 2 / (1 + u * u + v * v) : 1;
      if (!Number.isFinite(u) || Math.hypot(u, v) > 1e3) continue;                                // (the pole that is opposite the middle)
      assert.ok(Math.hypot(open[3 * i] - grown * k * u, open[3 * i + 1] - grown * k * v) < 1e-4 * Math.max(1, grown), `${name}: a point of the flat sheet lies elsewhere than the tile's`);
      if (kappa >= 0) assert.ok(Math.abs(open[3 * i + 2]) < 1e-6, name);
    }
  }
});

test('all the way it is one sheet: the same triangles, none of which shrinks to nothing, and no point goes far at a stroke', () => {
  for (const name of NAMES) {
    const { o } = opening(name), { tri, uv } = o.mesh.at(1), ends = [1, 0].map((t) => areasOf(at(o, t), tri)), whole = sum(ends[0]), half = at(o, 0.5);
    let was = at(o, 1), most = 0, small = 0, all = 0;
    for (let i = 79; i >= 0; i--) {
      const m = o.mesh.at(i / 80), P = Float64Array.from(m.pos);
      assert.ok(m.tri === tri && m.uv === uv, name);
      for (let j = 0; j < P.length; j += 3) most = Math.max(most, Math.hypot(P[j] - was[j], P[j + 1] - was[j + 1], P[j + 2] - was[j + 2]));
      was = P;
      if (i % 16) continue;
      areasOf(P, tri).forEach((v, k) => { const l = Math.min(ends[0][k], ends[1][k]); if (l > 1e-7 * whole) { all++; if (v < 0.3 * l) small++; } });
      assert.ok(m.norm.every(Number.isFinite), name);
    }
    assert.ok(most < 0.08, `${name}: a point goes ${most.toFixed(3)} in an eightieth of the way`);
    assert.ok(small < 5e-3 * all, `${name}: ${small} of ${all} triangles are under a third of what they are at both ends`);
    // (and back again: nothing is left of where it has been)
    assert.deepEqual(at(o, 0.5), half, name);
  }
});

// (Until Thu 24 Dec 2026 a digit's last place said which side a rosette's plate shows, for a flat plate holds nothing: under Plain ∗• and its like went from teal to sand at the press.)
test('a plate shows on its way the side that it showed closed: its outside, also where it is quite flat', () => {
  for (const name of ['*.', '*3.', '*6.', '*ii', '*22i', '*333', '*642', '*iiii', '3*2']) assert.equal(shapeOf(opening(name).model).side, 1, name);
  for (const name of ['3.', '6.', 'ii']) assert.equal(shapeOf(opening(name).model).side, 2, `${name}, a cone or a tube, which is cut and shows its inside`);
});

// His yes of Wed 23 Dec 2026, to the pillows' flaps coming toward him.
test('every ball with cone points opens toward the eye: the tile shows its inside, and half open its flaps stand nearer than its middle', () => {
  for (const name of ['2222', '333', '442', '632', '3333', '237', '2223', 'oo', 'ooo']) {
    const { model, o } = opening(name), { uv, n } = o, mid = [0, 1].map((k) => sum(Array.from({ length: n }, (_, i) => uv[2 * i + k])) / n), far = (i) => Math.hypot(uv[2 * i] - mid[0], uv[2 * i + 1] - mid[1]);
    assert.equal(shapeOf(model).side, 2, name);
    const out = Array.from({ length: n }, (_, i) => i).sort((a, b) => far(a) - far(b)), k = Math.floor(n / 4);
    for (const t of [0.15, 0.35]) {
      const P = at(o, t), depth = (l) => sum(l.map((i) => P[3 * i + 2])) / l.length, by = depth(out.slice(-k)) - depth(out.slice(0, k));
      assert.ok(by > 0.01, `${name} at ${t}: the flaps stand ${by.toFixed(3)} nearer`);
    }
  }
});

test('the cushion 2222 opens at every Length and Twist, and its print keeps its place on it as they are slid', () => {
  const at = (len, tw) => { const m = makeModel('2222'); m.st.len = len; m.st.tw = tw; return m; }, laid = (len, tw) => { const { uv } = printedUnfold(at(len, tw), CELL).mesh.at(1); return Float64Array.from(uv, (v, i) => v - uv[i % 2]); };
  for (const [len, tw] of [[0.5, 0.3], [2, 0], [2.2, 0], [3, 0], [3, 0.1], [3.4, 0.4], [5, 0], [5, -0.45]]) { const { o } = openedOf(at(len, tw)); assert.ok(o && !o.outward, `${len}, ${tw}: it has no opening, or shows its outside`); }
  // (told from its first point: at Length 2 and at Twist 1/4 it jumped onto its mirror image for some hours of 24 Dec 2026)
  for (const way of [(s) => [1.4 + 2 * s, 0], (s) => [2, 0.5 * s], (s) => [3, 0.5 * s]]) {
    let was = laid(...way(0));
    for (let k = 1; k <= 50; k++) { const now = laid(...way(k / 50)); let far = 0; for (let i = 0; i < now.length; i += 2) far = Math.max(far, Math.hypot(now[i] - was[i], now[i + 1] - was[i + 1])); assert.ok(far < 0.15, `${way(k / 50)}: the print goes ${far.toFixed(2)} at a stroke`); was = now; }
  }
});

/** The stage's eye on a figure that stands about c as wide as r (camera.js): a picture w by h, whose half height at the figure's middle is as much as the figure is and a little more. */
function eyeOn(c, r, w, h, q = viewOf(HOME_EYE.az, HOME_EYE.el)) {
  const { r: x, u: y, e } = axesOf(q), P5 = 1 / Math.tan(0.25), dist = (1.048 * r * P5) / 0.94, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const P = [(P5 * h) / w, 0, 0, 0, 0, P5], VP = [...[0, 1, 2].flatMap((i) => [P[0] * x[i], P5 * y[i], 0, -e[i]]), -P[0] * dot(x, c), -P5 * dot(y, c), 0, dist + dot(e, c)];
  return { q, VP, P, dist, tg: c, r: x, u: y, eye: c.map((v, i) => v + dist * e[i]) };
}
/** How far out of the middle of a picture of W by W the farthest point of a shape that opens is seen at a place of its way: 1 is as far as the middle of a side. */
const farthestOf = (shape, eye, W, out = { VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) }) => (t) => {
  const M = printedHullCamera(printFrame({ shape, t, tile: 0, zoom: 1, cellScale: 1 }, W, W), eye, out).VP, { pos } = shape.mesh.at(t);
  let far = 0;
  for (let i = 0; i < pos.length; i += 3) { const [x, y, , k] = [0, 1, 2, 3].map((j) => M[j] * pos[i] + M[4 + j] * pos[i + 1] + M[8 + j] * pos[i + 2] + M[12 + j]); far = Math.max(far, Math.hypot(x, y) / k); }
  return far;
};
// (drawn as large as its tile asks each of these would go over the edge on its way: 222 by a quarter of the picture's half)
test('nor does it from behind, where the back opens, to an eye that looks at that as the one at home does at the front', () => {
  for (const name of ['222', '532', 'x', '23x', '55', '***', 'ooooo']) {
    const { model } = opening(name); whole(makeOpen(model, 1, true));
    const w = printedUnfold(model, CELL), shape = openShape(model, w, true, 1, null, true), { r, u, e } = standing(shape), stands = fromAxes(r, u, e), q = qmul(qmul(qmul(viewOf(HOME_EYE.az, HOME_EYE.el), qconj(stands)), [0, -1, 0, 0]), stands);
    const far = farthestOf(shape, eyeOn(shape.centre, w.radius || 1, 800, 800, q), 800), all = Array.from({ length: 20 }, (_, i) => far(i / 20)), bare = farthestOf({ ...shape, trim: null }, eyeOn(shape.centre, w.radius || 1, 800, 800, q), 800);
    assert.ok(shape.behind && Math.max(...all) < 0.97 && Math.max(...all.map((_, i) => bare(i / 20))) > 1, `${name}: out to ${Math.max(...all).toFixed(3)}`);
  }
});
test('no part of it leaves the picture on its way, and none jumps as the copies begin to come', () => {
  for (const name of [...NAMES, 'ooo', '237', '*642']) for (const pole of ['oo', '237'].includes(name) ? [1, 0] : [1]) {
    const { model } = opening(name, pole), shape = shapeOf(model, pole), { closed: w } = shape, W = 800, farthest = farthestOf(shape, eyeOn(shape.centre, w.radius || 1, W, W), W);
    const shut = farthest(1);
    for (let i = 19; i >= 0; i--) assert.ok(farthest(i / 20) < Math.max(1, shut) + 0.01, `${name}: at ${i / 20} it goes out to ${farthest(i / 20).toFixed(3)} of the picture`);
    // (where the flat sheet has its points, and where the tile has them as the first copy sets off)
    const sheet = printFrame({ shape, t: 0, tile: 0, zoom: 1, cellScale: 1 }, W, W), tile = printFrame({ shape, t: 0, tile: 1e-9, zoom: 1, cellScale: 1 }, W, W), { pos } = shape.mesh.at(0), { kappa } = shape, round = rot(sheet.turn);
    for (let i = 0; i < shape.uv.length / 2; i += 11) {
      const u = shape.uv[2 * i], v = shape.uv[2 * i + 1], r = u * u + v * v;
      if (!(r < 1e6)) continue;
      const q = apply(tile.camera, kappa ? [2 * u, 2 * v, 1 + kappa * r] : [u, v, 1]), k = kappa > 0 ? q[2] + tile.pole * (1 - r) : kappa < 0 ? 1 + r : 1, p = apply(round, [pos[3 * i], pos[3 * i + 1], 1]);
      assert.ok(Math.hypot(p[0] * sheet.x - (q[0] / k) * tile.x, p[1] * sheet.y - (q[1] / k) * tile.y) < 2e-3, `${name}, pole ${pole}: a point jumps ${(200 * Math.hypot(p[0] * sheet.x - (q[0] / k) * tile.x, p[1] * sheet.y - (q[1] / k) * tile.y)).toFixed(1)} px of 400`);
    }
  }
});

test('on the hyperbolic plane the tile stands as large as the picture allows until its copies come', () => {
  for (const name of ['oo', '3333', '237', '*642', '4*3', 'xxx']) for (const pole of [1, 0]) {
    const { o } = opening(name, pole), far = Math.max(...o.ring.map((p) => seenFar(o.plane.dist([0, 0, 1], p), pole)));
    assert.ok(o.copies.grown(0) * far > 0.8 && o.copies.grown(0) * far < 1.001, `${name}, pole ${pole}: ${(o.copies.grown(0) * far).toFixed(3)} of it`);
  }
});

// (The strip stands over the foot of the picture. 3333, oo, 22222 and 2222 had their lowest corner under it, and at a phone's size it hid a ninth of the tile.)
test('the open tile stands above the strip of keys, and neither the closed figure nor the pattern moves for it', () => {
  for (const [W, H, foot] of [[800, 800, 0.06], [386, 386, 0.135], [1000, 745, 0.07], [412, 700, 0.07]]) {
    for (const name of ['oo', '3333', '2222', '532', '*333', 'xxx']) {
      const { model } = opening(name), shape = shapeOf(model), at = (t, tile, strip = foot) => printFrame({ shape, t, tile, zoom: 1, cellScale: 1, foot: strip }, W, H);
      for (const [t, tile] of [[1, 0], [0, 0.6], [0, 0.8], [0, 1]]) assert.deepEqual(at(t, tile), at(t, tile, 0), `${name} in ${W} by ${H}, at ${t}, ${tile}: as without a strip`);
      const f = at(0, 0), { pos } = shape.mesh.at(0), round = rot(f.turn), top = 0.94 * Math.min(W, H) / H;
      let low = 1, high = -1;
      for (let i = 0; i < pos.length; i += 3) { const y = apply(round, [pos[i], pos[i + 1], 1])[1] * f.y + f.shift[1]; low = Math.min(low, y); high = Math.max(high, y); }
      assert.ok(low > 2 * foot - 1 - 1e-6 && high < top + 1e-6, `${name} in ${W} by ${H}: from ${low.toFixed(3)} to ${high.toFixed(3)}, and the strip ends at ${(2 * foot - 1).toFixed(3)}`);
    }
    // (a tile that ends above the strip as it is stays where it is, as large as it is; and one that does not is no higher than it has to be)
    for (const name of ['*2222', '*642', '2*2', '632', '432', '333']) {
      const { model } = opening(name), shape = shapeOf(model), at = (strip) => printFrame({ shape, t: 0, tile: 0, zoom: 1, cellScale: 1, foot: strip }, W, H), f = at(0), { pos } = shape.mesh.at(0), round = rot(f.turn), now = at(foot);
      let low = 1;
      for (let i = 0; i < pos.length; i += 3) low = Math.min(low, apply(round, [pos[i], pos[i + 1], 1])[1] * f.y + f.shift[1]);
      if (low > 2 * foot - 1) assert.deepEqual([now.y, now.shift[1]], [f.y, f.shift[1]], `${name} in ${W} by ${H} ends at ${low.toFixed(3)} without the strip, which ends at ${(2 * foot - 1).toFixed(3)}`);
      else assert.ok(low * (now.y / f.y) + now.shift[1] < 2 * foot - 1 + 1e-3, `${name} in ${W} by ${H}: higher than it has to be`);
    }
    // (evenly: so much of the picture's height in a sixtieth of the way, at the most)
    const way = [...Array.from({ length: 61 }, (_, k) => [1 - k / 60, 0]), ...Array.from({ length: 60 }, (_, k) => [0, (k + 1) / 60])].map(([t, tile]) => clearOf({ t, tile, foot }, W, H));
    way.slice(1).forEach((c, k) => assert.ok(Math.abs(c.up - way[k].up) < 0.006 && Math.abs(c.size - way[k].size) < 0.006, `in ${W} by ${H}, step ${k}`));
    assert.ok(W < H ? way.every((c) => c.size === 1 && c.up === 0) : way[60].size > 0.85 && way[60].size < 1, `${W} by ${H}: no smaller than it has to be`);
  }
});
