// A figure's fill on the hyperbolic plane (src/chain-gl-geom.js): its triangles are cut once, as its points lie in
// the disc round its own middle, and drawn with straight sides wherever a chart puts a copy. They have to be the
// figure there too.
//
// His note of Fri 11 Dec 2026, 15:38, of 23∞ in the half plane at five times, in the Commas: "I just zoomed in on
// the commas visualization and it looks a little blocky". A straight facet stood across the hollow side of the
// cusp's comma: a triangle whose side ran the length of the comma, turned over by the chart.
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCommaMeshData, earClip2D, evenTris, cutFill, ladderTris, ID3 } from '../src/chain-gl-geom.js';
import { MOTIFS, lone, figure, kaleido, lift, buildCommaPoly, like } from '../src/motifs.js';
import { commaPolys, figuresFor } from '../src/commas.js';
import { makeModel } from '../src/model.js';

// a motion of the hyperbolic plane: a turn, then a slide by d along the first axis, then a turn
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const slide = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const mul = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return C; };
const apply = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];
// the three charts, each as the place of a point of the hyperboloid
const CHARTS = {
  disc: (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])],
  klein: (p) => [p[0] / p[2], p[1] / p[2]],
  // (the half plane: the disc's point w goes to i (1 + w) / (1 - w))
  uhp: (p) => { const x = p[0] / (1 + p[2]), y = p[1] / (1 + p[2]), d = (1 - x) * (1 - x) + y * y; return [(-2 * y) / d, (1 - x * x - y * y) / d]; },
};
const signed = (a, b, c) => 0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
/** The inner triangles of a mesh (8 numbers a corner: place, the place it is drawn out to, how far, how strong): [[p, p, p]…]. */
const innerTris = (mesh) => {
  const out = [], d = mesh.data;
  for (let v = 0; v + 2 < mesh.vertCount; v += 3) {
    const tri = [0, 1, 2].map((k) => ({ p: [d[8 * (v + k)], d[8 * (v + k) + 1], d[8 * (v + k) + 2]], ext: d[8 * (v + k) + 6] }));
    if (tri.every((q) => q.ext === 0)) out.push(tri.map((q) => q.p));
  }
  return out;
};
const MOTIONS = [turn(0), mul(slide(1.2), turn(0.7)), mul(turn(2.1), mul(slide(2.0), turn(-1.3))), mul(turn(-0.4), mul(slide(2.6), turn(2.9)))];
/** Of the triangles drawn in a chart after a motion: how many are turned over, and how much of the picture they wrongly cover (of the figure's area). */
const turnedOver = (tris, chart, M) => {
  let all = 0, wrong = 0, count = 0;
  for (const t of tris) {
    const [a, b, c] = t.map((p) => CHARTS[chart](apply(M, p))), s = signed(a, b, c);
    all += s;
    if (s < 0) { wrong -= s; if (-s > 1e-12) count++; }
  }
  return { count, share: Math.abs(all) > 0 ? wrong / Math.abs(all) : 0 };
};

test('a comma\'s outline is a ladder: its point k stands across the comma from its point n - 1 - k, and every polygon made from it point for point says so too', () => {
  const at = (r, phi) => [r * Math.cos(phi), r * Math.sin(phi)];
  for (const [N, headSteps] of [[16, 10], [11, 10], [7, 10], [10, 6], [4, 6]]) {
    for (const hand of [1, -1]) {
      const poly = buildCommaPoly(N, headSteps, 0.4, 0.15, 2.0, hand, at), n = poly.length, h = poly.half;
      assert.ok(n === 2 * h && h === N + 1 + Math.floor((headSteps | 1) / 2), `${N} sides and a head of ${headSteps}: ${n} points, in pairs`);
      // each rung is no longer than the comma is wide, and the rungs do not cross: every quad between two rungs has
      // the outline's own sense
      const sense = Math.sign(poly.reduce((sum, q, i) => { const r = poly[(i + 1) % n]; return sum + q[0] * r[1] - r[0] * q[1]; }, 0));
      for (let k = 0; k < h; k++) {
        const a = poly[k], b = poly[n - 1 - k];
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2 * 0.15 + 1e-9, `rung ${k} is no longer than the head is wide`);
        if (k + 1 < h) {
          const c = poly[k + 1], d = poly[n - 2 - k];
          assert.ok(sense * signed(a, c, d) >= -1e-12 && sense * signed(a, d, b) >= -1e-12, `the quad after rung ${k} lies the way the outline runs`);
        }
      }
      // the tip is the last rung, and it is a point
      assert.ok(Math.hypot(poly[h - 1][0] - poly[h][0], poly[h - 1][1] - poly[h][1]) < 1e-12, 'the tip');
    }
  }
  // made from it point for point: turned, lifted, set out by its edge, put at a cusp
  for (const got of [lone('drops', 0.5), figure('drops', 3, 0.8), kaleido('drops', 4, 0.6)]) {
    for (const poly of got.fill.concat(got.edge)) assert.ok(poly.half > 0 && poly.length === 2 * poly.half, 'a figure of the Commas and its dark edge');
    for (const poly of got.fill) assert.ok(lift(poly, 'H').half === poly.half && lift(poly, 'S').half === poly.half);
  }
  for (const poly of commaPolys(3, 0.5, 'H')) assert.ok(poly.half > 0 && poly.length === 2 * poly.half, 'the old commas');
  for (const sig of ['23i', '3333', 'o2', '*2223']) {
    const m = makeModel(sig), got = figuresFor(m, [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4].slice(0, 8), 'drops');
    let seen = 0;
    for (const set of got.polys.concat(got.under)) for (const poly of set || []) { seen++; assert.ok(poly.half > 0 && poly.length === 2 * poly.half, `${sig}: every figure the Commas hand the pane is a ladder`); }
    assert.ok(seen > 0, `${sig}: figures`);
  }
  // (and a polygon of another length is not said to be one)
  assert.equal(like(buildCommaPoly(8, 6, 0.4, 0.1, 1, 1, at), [[0, 0], [1, 0], [0, 1]]).half, undefined);
});

test('the triangles of a ladder, rung by rung: they cover the outline once, meet side to side, and none has a side that is not a rung, a diagonal between two rungs or a side of the outline', () => {
  const at = (r, phi) => [r * Math.cos(phi), r * Math.sin(phi)];
  const poly = buildCommaPoly(16, 10, 0.4, 0.15, 2.0, 1, at), n = poly.length;
  const areaOf = (pts) => pts.reduce((sum, q, i) => { const r = pts[(i + 1) % pts.length]; return sum + 0.5 * (q[0] * r[1] - r[0] * q[1]); }, 0);
  for (const turned of [false, true]) {
    // (the outline as the mesh has it: run anticlockwise; `turned` says it was put the other way round for that)
    const pts = turned ? poly.slice().reverse().slice().reverse().map((q) => [q[0], -q[1]]).reverse() : poly;
    const T = ladderTris(n, false, turned);
    assert.equal(T.length / 3, n - 2, 'n - 2 triangles');
    let sum = 0;
    for (let t = 0; t < T.length; t += 3) { const s = signed(pts[T[t]], pts[T[t + 1]], pts[T[t + 2]]); assert.ok(s >= -1e-12, `triangle ${t / 3} lies the way the outline runs (${s})`); sum += s; }
    assert.ok(Math.abs(sum - areaOf(pts)) < 1e-12 && sum > 0, `the outline's area (${sum})`);
  }
  // the points of the curve: the point q stands across from the point N - q
  for (const N of [16, 176]) {
    const T = ladderTris(N, true, false), sides = new Map();
    assert.equal(T.length / 3, N - 2);
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3], key = Math.min(a, b) + ' ' + Math.max(a, b); sides.set(key, (sides.get(key) || 0) + 1); }
    for (const [key, count] of sides) {
      const [a, b] = key.split(' ').map(Number), rim = b - a === 1 || b - a === N - 1;
      assert.equal(count, rim ? 1 : 2, `the side ${key}`);
      if (!rim) assert.ok(a + b === N || a + b === N - 1 || a + b === N + 1, `the inner side ${key} is a rung or the diagonal between two`);
    }
  }
});

test('a comma is its triangles in every chart, wherever a copy stands: none is turned over by the chart (the Commas at a cone point, alone, at a corner, and their dark edges)', () => {
  const figures = [
    ['a comma alone, as a cusp or a handle has it', lone('drops', 0.55)],
    ['round a cone point of order 2', figure('drops', 2, 0.9)],
    ['round a cone point of order 3', figure('drops', 3, 0.8)],
    ['at a corner of order 2', kaleido('drops', 2, 0.62)],
  ];
  let worstOld = 0;
  for (const [name, got] of figures) {
    for (const flat of [got.fill[0], got.edge[0]]) {
      const poly = lift(flat, 'H');
      for (const smooth of [true, false]) {
        const tris = innerTris(buildCommaMeshData([poly], ID3, true, smooth));
        assert.ok(tris.length > 20 && tris.length < 400, `${name}: a mesh of no more triangles than it had (${tris.length})`);
        for (const chart of Object.keys(CHARTS)) for (const M of MOTIONS) {
          const bad = turnedOver(tris, chart, M);
          assert.ok(bad.count === 0, `${name}, ${smooth ? 'as a curve' : 'with straight sides'}, in the ${chart}: ${bad.count} triangles turned over, ${(100 * bad.share).toFixed(3)} % of the figure`);
        }
      }
      // (and the triangles as they were cut before, by the corners alone, are turned over somewhere: the check can fail)
      const disc = poly.map(CHARTS.disc), xs = disc.map((q) => q[0]), ys = disc.map((q) => q[1]);
      let area = 0; for (let i = 0; i < xs.length; i++) { const j = (i + 1) % xs.length; area += xs[i] * ys[j] - xs[j] * ys[i]; }
      if (area < 0) { xs.reverse(); ys.reverse(); poly.reverse(); }
      const old = earClip2D(xs, ys), oldTris = [];
      for (let t = 0; t < old.length; t += 3) oldTris.push([poly[old[t]], poly[old[t + 1]], poly[old[t + 2]]]);
      for (const M of MOTIONS) worstOld = Math.max(worstOld, turnedOver(oldTris, 'uhp', M).share);
    }
  }
  assert.ok(worstOld > 2e-3, `cut by its corners alone, a comma had triangles turned over in the half plane: ${(100 * worstOld).toFixed(2)} % of it at worst`);
});

// His note of Fri 11 Dec 2026, 22:04, of oo in the Scrolls, in the disc at one and a half times: "my current, twist,
// twisty thingy, it's rendered, unevenly. … If I zoom out, the, the, the outline of the thing just appears and
// disappears". The Commas had been mended that evening and the Scrolls and the Pinwheels had not: a scroll's band was
// cut by its corners, and the long triangles of its dark under-figure stood across the coil wherever a copy was.

/** The circle through three points of the disc: how far its farthest point is from the disc's middle. */
const reachOfCircle = (a, b, c) => {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])), A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2;
  const x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
  return Math.hypot(x, y) + Math.hypot(a[0] - x, a[1] - y);
};
const inDisc = (poly) => {
  const pts = poly.map(CHARTS.disc), one = pts.filter((q, i) => Math.hypot(q[0] - pts[(i + 1) % pts.length][0], q[1] - pts[(i + 1) % pts.length][1]) > 1e-7);
  let area = 0; one.forEach((q, i) => { const r = one[(i + 1) % one.length]; area += q[0] * r[1] - r[0] * q[1]; });
  if (area < 0) one.reverse();
  return { xs: one.map((q) => q[0]), ys: one.map((q) => q[1]), area: Math.abs(area) / 2 };
};

test('every figure print is its triangles in every chart, wherever a copy stands: the Scrolls, the Pinwheels and the Commas, alone, round a cone point of order 1 to 12 and at a corner of order 1 to 8, the fill and its dark edge, as a curve and with straight sides', () => {
  let figures = 0, worstOld = 0, oldOver = 0;
  for (const style of MOTIFS) {
    const list = [['alone', lone(style, 0.55)], ['alone and large', lone(style, 1.1)]];
    for (let p = 1; p <= 12; p++) list.push([`round a cone point of order ${p}`, figure(style, p, 0.9)]);
    for (let p = 1; p <= 8; p++) list.push([`at a corner of order ${p}`, kaleido(style, p, 0.8)]);
    for (const [name, got] of list) for (const flat of [got.fill, got.edge]) {
      figures++;
      const polys = flat.map((poly) => lift(poly, 'H'));
      for (const smooth of [true, false]) {
        const tris = innerTris(buildCommaMeshData(polys, ID3, true, smooth));
        // (one rule holds for all the places and all the charts at once: a chart takes a circle to a circle, so a
        // triangle whose circle lies inside the disc keeps its sense. And the places themselves, for three of the list.)
        let wrong = 0, all = 0, folded = 0;
        for (const t of tris) {
          const q = t.map(CHARTS.disc), s = signed(...q);
          all += Math.abs(s); if (s < 0) { wrong -= s; folded++; }
          if (s < 1e-9) continue;                                                  // (a comma's tip is one point twice)
          assert.ok(reachOfCircle(...q) < 0.97, `${style}, ${name}, ${smooth ? 'as a curve' : 'with straight sides'}: a triangle's circle reaches ${reachOfCircle(...q).toFixed(2)}, the rim is at 1`);
        }
        // (at a corner of order 7 and 8 a few slivers at the tip of a comma's dark edge fold over: under a fifth of a
        // hundredth of it, no pixel of any picture)
        assert.ok(wrong <= 2e-3 * all, `${style}, ${name}: the triangles lie the way their outline runs (${(100 * wrong / all).toFixed(3)} % the other way)`);
        for (const chart of Object.keys(CHARTS)) for (const M of MOTIONS) {
          const bad = turnedOver(tris, chart, M);
          assert.ok(bad.count <= folded, `${style}, ${name}, in the ${chart}: ${bad.count} triangles turned over, ${(100 * bad.share).toFixed(2)} % of the figure`);
        }
      }
      // (the same outlines cut by their corners alone: the check can fail)
      const { xs, ys } = inDisc(polys[0]), T = earClip2D(xs, ys), old = [];
      for (let t = 0; t < T.length; t += 3) old.push([T[t], T[t + 1], T[t + 2]].map((i) => { const z = 1 - xs[i] ** 2 - ys[i] ** 2; return [2 * xs[i] / z, 2 * ys[i] / z, (2 - z) / z]; }));
      let share = 0; for (const M of MOTIONS) for (const chart of ['disc', 'uhp']) share = Math.max(share, turnedOver(old, chart, M).share);
      if (share > 1e-3) oldOver++;
      worstOld = Math.max(worstOld, share);
    }
  }
  assert.equal(figures, MOTIFS.length * 22 * 2);
  assert.ok(oldOver > figures / 3 && worstOld > 0.1, `cut by its corners alone, ${oldOver} of ${figures} were wrong somewhere, ${(100 * worstOld).toFixed(0)} % of one at worst`);
});

test('evening out a polygon\'s triangles changes none of its sides and leaves no corner inside a neighbour\'s circle; a copy of a figure turned about its point takes the triangles of the one before', () => {
  // (a spiral band, a comb, a star: polygons whose corners cut into long thin pieces)
  const spiral = (() => { const L = [], R = []; for (let i = 0; i <= 60; i++) { const a = i * 0.12, r = 0.08 + 0.004 * i; L.push([(r + 0.02) * Math.cos(a), (r + 0.02) * Math.sin(a)]); R.push([(r - 0.02) * Math.cos(a), (r - 0.02) * Math.sin(a)]); } return L.concat(R.reverse()); })();
  const comb = (() => { const q = []; for (let i = 0; i < 9; i++) q.push([0.05 * i, 0.3 * (i % 2)]); q.push([0.4, -0.1], [0, -0.1]); return q.reverse(); })();
  const star = Array.from({ length: 24 }, (_, i) => { const a = (Math.PI * i) / 12, r = i % 2 ? 0.1 : 0.4; return [r * Math.cos(a), r * Math.sin(a)]; });
  for (const [name, poly] of [['a spiral band', spiral], ['a comb', comb], ['a star', star]]) {
    const n = poly.length, xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), at = (i) => poly[i];
    const T = evenTris(earClip2D(xs, ys), xs, ys), area = 0.5 * poly.reduce((s, q, i) => { const r = poly[(i + 1) % n]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
    assert.equal(T.length, 3 * (n - 2), name);
    let sum = 0; const sides = new Map();
    for (let t = 0; t < T.length; t += 3) {
      const s = signed(at(T[t]), at(T[t + 1]), at(T[t + 2])); assert.ok(s > 0, `${name}: a triangle turned over`); sum += s;
      for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3], c = T[t + (e + 2) % 3], key = Math.min(a, b) + ' ' + Math.max(a, b); if (!sides.has(key)) sides.set(key, []); sides.get(key).push([a, b, c]); }
    }
    assert.ok(Math.abs(sum - area) < 1e-12, `${name}: the triangles cover it once`);
    for (const [key, two] of sides) {
      const [a, b] = key.split(' ').map(Number), rim = b - a === 1 || b - a === n - 1;
      assert.equal(two.length, rim ? 1 : 2, `${name}: the side ${key}`);
      if (rim) continue;
      // (the corner across the side lies outside the circle of the triangle on this side of it)
      const [p, q, r] = two[0].map(at), w = at(two[1][2]), d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
      const P = p[0] ** 2 + p[1] ** 2, Q = q[0] ** 2 + q[1] ** 2, R = r[0] ** 2 + r[1] ** 2, x = (P * (q[1] - r[1]) + Q * (r[1] - p[1]) + R * (p[1] - q[1])) / d, y = (P * (r[0] - q[0]) + Q * (p[0] - r[0]) + R * (q[0] - p[0])) / d;
      assert.ok(Math.hypot(w[0] - x, w[1] - y) >= Math.hypot(p[0] - x, p[1] - y) - 1e-9, `${name}: a corner inside the circle across the side ${key}`);
    }
  }
  // turned about the origin, and turned over: the triangles of each are right for it, whichever was cut before it
  const base = spiral.map((q) => q.slice()), copies = [];
  for (let k = 0; k < 7; k++) { const c = Math.cos(k * 0.9), s = Math.sin(k * 0.9), q = base.map(([x, y]) => [c * x - s * y, s * x + c * y]); copies.push(q, q.map(([x, y]) => [x, -y]).reverse()); }
  copies.push(star);
  for (const q of copies.concat(copies.slice().reverse())) {
    const xs = q.map((w) => w[0]), ys = q.map((w) => w[1]), T = cutFill(xs, ys), area = 0.5 * q.reduce((s, w, i) => { const r = q[(i + 1) % q.length]; return s + w[0] * r[1] - r[0] * w[1]; }, 0);
    let sum = 0; for (let t = 0; t < T.length; t += 3) { const s = signed(q[T[t]], q[T[t + 1]], q[T[t + 2]]); assert.ok(s > 0); sum += s; }
    assert.ok(T.length === 3 * (q.length - 2) && Math.abs(sum - area) < 1e-12);
  }
});
