// The copies of an open tile (src/open-copies.js, src/open-unfold.js, copiesOf): they are the pattern's own tiles, each once, and come one ring after the other
// while the picture draws back for them. One plan for every surface since Thu 24 Dec 2026, where the two handled ones, the bent pillows and the flat ones had each its
// own: what was held of those (test/double-copies.test.js, handle-shape.test.js, printed-unfold.test.js) is held here of surfaces of every kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, encode, makeModel, refresh, setLen, setTw } from '../src/model.js';
import { I3, apply, det, mul } from '../src/three-planes.js';
import { matDiff, rot, tx } from '../src/hyp.js';
import { tilesNear } from '../src/tile-walk.js';
import { skinInk, skinPrint } from '../src/skin-print.js';
import { seenFar } from '../src/disc-pole.js';
import { makeSome, openOf } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { covered, opening, openedOf, restOf, shapeOf } from './_open-helpers.js';

const O = [0, 0, 1];
/** Cone points, handles, mirrors, corners, cross-caps (on xxxx more stands together at the tip of one than belongs together), a hat, two mirrors whose tile reaches far, a cusp, two cross-caps beside two mirrors; bent, flat and round. */
const NAMES = ['oo', '237', '*642', 'xxx', 'xxxx', '**xx', '*642*', 'x*23i', '632', '*333', '4*2', '532', '3*2'];
/** How far from the tile's middle the copies cover the plane once all of them are at rest. */
const coverOf = (o) => whole(o.copiesTo()).cover(1);
function rnd(seed = 7) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
/** A place of the plane at the distance r and in the direction a. */
const placeAt = (kappa, r, a) => (kappa > 0 ? [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)] : kappa < 0 ? [Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)] : [r * Math.cos(a), r * Math.sin(a), 1]);
/** Is a place in the tile? By its border, whose sides are straight where a place (x, y, z) stands at xy/z. */
function within(ring, [x, y, z]) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j], ay = a[1] / a[2], by = b[1] / b[2], py = y / z; if ((ay > py) !== (by > py) && x / z < ((b[0] / b[2] - a[0] / a[2]) * (py - ay)) / (by - ay) + a[0] / a[2]) odd = !odd; }
  return odd;
}
/** How large the tile is on the ball. */
function sizeOnBall({ places, tri }) {
  let all = 0;
  const at = (i) => places.subarray(3 * i, 3 * i + 3), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])], d = a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); all += Math.abs(2 * Math.atan2(d, 1 + dot(a, b) + dot(b, c) + dot(c, a))); }
  return all;
}

test('the copies at rest lie side by side: every place that they reach is on one of them, and on no other', () => {
  // (and a pillow with sixteen corners, whose tile has a border of 140: a copy of it that comes in from the rim is near the middle with a small part of one side)
  for (const name of [...NAMES, '6666666666666666']) {
    const { o } = opening(name), { plane, ring, reach } = o, rest = restOf(o);
    if (plane.kappa < 0) { assert.ok(Math.abs(rest.length * sizeOnBall(o) - 4 * Math.PI) < 0.02, `${name}: ${rest.length} tiles of ${sizeOnBall(o)}`); continue; }
    const back = rest.map((g) => ({ mid: plane.unit(apply(g, O)), g: plane.inv(g) })), far = coverOf(o), next = rnd(), miss = [];
    assert.ok(far > 3 * Math.min(1, reach), `${name}: they cover ${far}`);
    for (let k = 0; k < 400; k++) {
      // (as many near the middle as far out)
      const p = placeAt(plane.kappa, far * Math.sqrt(next()), 2 * Math.PI * next()), n = back.reduce((s, c) => s + (plane.dist(c.mid, p) < reach + 1e-6 && within(ring, apply(c.g, p)) ? 1 : 0), 0);
      if (n !== 1) miss.push([...p.map((v) => +v.toFixed(2)), n]);
    }
    // (a side is drawn by few points: along it a place in five hundred may be on none or on both)
    assert.ok(miss.length <= 4, `${name}: ${miss.length} of 400 places are on none or on two, ${JSON.stringify(miss.slice(0, 4))}`);
  }
});

// His note of Fri 11 Dec 2026, 20:35: "When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there". (Two copies whose borders had their points at other places
// left a hair's breadth between them, and near the globe's rim its far side was to be seen there in rows of dashes: 60 pixels of 532 at the iPad's size.)
// (And the same day the copies' chords were .13 radians long, and at that size the globe's outline, its edges and Plain's comma had corners to be seen.)
test('on the globe a copy is round, two copies have the points of the side between them in common, and no crack is left there', () => {
  for (const name of ['532', '432', '332', '3*2', '2*3', '222', '3x', '55', '22', 'x', '*532', '*222', '*22']) {
    const { o } = opening(name), { flat: { uv, tri }, plane, ways } = o, at = Array.from({ length: uv.length / 2 }, (_, i) => plane.lift(uv[2 * i], uv[2 * i + 1])), sides = new Map();
    // (all its sides, by the globe's radius: a chord of so much lies under half a thousandth below it. And the whole globe is no more than a phone draws in a picture)
    const long = Math.max(...Array.from(tri, (a, t) => { const b = tri[t % 3 === 2 ? t - 2 : t + 1]; return Math.hypot(...at[a].map((v, k) => v - at[b][k])); }));
    assert.ok(long < 0.0601 && (o.copies.count * tri.length) / 3 < 70000, `${name}: a side of ${long.toFixed(3)}, ${(o.copies.count * tri.length) / 3} triangles in all`);
    for (let t = 0; t < tri.length; t++) { const a = tri[t], b = tri[t % 3 === 2 ? t - 2 : t + 1], key = a < b ? `${a},${b}` : `${b},${a}`; sides.set(key, (sides.get(key) || 0) + 1); }
    // (over a mirror a copy is the tile's own image, and has its points as they are)
    if (name[0] === '*') continue;
    const border = [...sides].filter(([, n]) => n === 1).map(([key]) => key.split(',').map(Number)), points = [...new Set(border.flat())];
    let asked = 0;
    for (const { g } of ways) {
      const there = border.map(([a, b]) => [plane.unit(apply(g, at[a])), plane.unit(apply(g, at[b]))]);
      for (const p of points.map((i) => at[i])) {
        // (is it on the border of the copy over that side? By the chords, as they are drawn)
        let off = Infinity, corner = Infinity;
        for (const [a, b] of there) { const v = b.map((x, k) => x - a[k]), u = p.map((x, k) => x - a[k]), s = Math.max(0, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2))); off = Math.min(off, Math.hypot(...u.map((x, k) => x - s * v[k]))); corner = Math.min(corner, Math.hypot(...u), Math.hypot(...p.map((x, k) => x - b[k]))); }
        if (off > 0.005) continue;
        asked++;
        assert.ok(corner < 2.5e-3, `${name}: a point of its border with none of the next copy's beside it for ${corner.toFixed(4)}, ${off.toFixed(4)} off its side`);
      }
    }
    assert.ok(asked >= 10, `${name}: ${asked} asked`);
  }
});

test('each copy lies on the pattern as the tile does, and shows its mirror image where it was turned over', () => {
  for (const name of NAMES) {
    const { model, o } = opening(name), { home } = shapeOf(model), rule = skinPrint(model, 'quotient'), next = rnd(3), at = (i) => o.places.subarray(3 * i, 3 * i + 3);
    // (the middles of six of its triangles. A corner of one may lie on the very line between two inks, and falls on either side of it in every copy: one of the sheet's points in eighty does)
    const some = Array.from({ length: 6 }, () => { const t = 3 * Math.floor((next() * o.tri.length) / 3), [a, b, c] = [0, 1, 2].map((k) => at(o.tri[t + k])); return o.plane.unit([0, 1, 2].map((k) => a[k] + b[k] + c[k])); });
    const inks = (g) => some.map((p) => skinInk(rule, mul3(mul(home, g), p)).slice(0, 3)), own = inks(I3), like = (a, b) => a.filter((c, i) => c.every((v, k) => Math.abs(v - b[i][k]) < 1e-6)).length;
    let same = 0, over = 0, all = 0, turned = 0;
    for (const g of restOf(o)) { if (g[8] > 400) continue; const n = like(inks(g), own); if (det(g) > 0) { same += n; all += some.length; } else { over += n; turned += some.length; } }
    // (a place by the line between two inks may fall on either side of it, so far out)
    assert.ok(same > 0.9 * all, `${name}: ${same} of ${all} places have the tile's ink`);
    if (turned) assert.ok(over < 0.2 * turned, `${name}: ${over} of ${turned} on the copies that were turned over`);
  }
});
const mul3 = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];

/** Surfaces with cuts of his own, and slid and turned. */
function changed(name) {
  const m = makeModel(name), len = [1.4, 3.3, 3.7, 3.1, 3.8, 3.4], tw = [0.23, 0.41, -0.16, 0.17, -0.12, 0.08];
  Object.values(m.st.cuts).forEach((c, i) => { c.len = name === 'oo' ? len[i] : c.len * (1 + 0.1 * (i % 3)); c.tw = tw[i]; });
  m.st.view = mul(rot(0.7), mul(tx(-1.2), m.st.view));
  return refresh(m);
}
test('they are the tiles that the Pattern draws by a walk of its own', () => {
  for (const [name, model] of [['oo', makeModel('oo')], ['oo, its cuts changed', changed('oo')], ['ooo, its cuts changed', changed('ooo')], ['2223', makeModel('2223')], ['237', makeModel('237')]]) {
    const { o } = openedOf(model), { home } = shapeOf(model), { plane } = o, back = plane.inv(home), mid = plane.unit(apply(home, O)), rest = restOf(o).map((g) => mul(mul(home, g), back)), taken = new Set(), cover = coverOf(o);
    // (as far out as the copies go; beyond it the pattern itself fills the last pixels)
    const walk = tilesNear(model.geo, name === '237' ? 2.6 : 4.2, { from: { y: model.st.root, par: 0, M: I3 } }).filter((t) => t.y === model.st.root && !t.par && plane.dist(mid, plane.unit(apply(t.M, mid))) < cover);
    assert.ok(walk.length > 6, `${name}: ${walk.length} tiles`);
    for (const { M } of walk) { const i = rest.findIndex((g) => matDiff(M, g) < M[8] * 1e-4); assert.ok(i >= 0 && !taken.has(i), `${name}: a tile without a copy, ${M[8].toFixed(1)} out`); taken.add(i); }
  }
});

test('each comes out from under a neighbour, which may be on its way itself, over the side between them, and lands where it stays', () => {
  for (const name of ['oo', '237', '*642', '4*2', '532', '3*2', 'xxx']) {
    const { o } = opening(name), { plane, copies, ring } = o, rest = restOf(o), few = [O, ring[0], ring[Math.floor(ring.length / 2)]], many = Math.min(copies.count, 90);
    // (where a place stands in the picture; and how far apart two motions leave the tile there)
    const seen = (M, p) => { const q = apply(M, p); return plane.kappa > 0 ? [q[0] / (q[2] + 1), q[1] / (q[2] + 1)] : q; }, apart = (g, h) => Math.max(...few.map((p) => { const a = seen(g, p), b = seen(h, p); return Math.hypot(...a.map((v, i) => v - b[i])); }));
    // the first share of the way at which something is so
    const firstWhere = (is) => { let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (is(m)) hi = m; else lo = m; } return hi; };
    assert.deepEqual(copies.at(0, 0), I3);
    assert.equal(copies.depth(0), 0);
    for (let i = 1; i < many; i++) {
      assert.equal(copies.at(i, 0), null);
      const leaves = firstWhere((t) => copies.at(i, t) !== null), lands = firstWhere((t) => copies.at(i, t) === rest[i]), off = copies.at(i, leaves);
      assert.ok(leaves < lands && lands <= 1, `${name}: copy ${i} is on its way from ${leaves} to ${lands}`);
      assert.ok(apart(copies.at(i, lands - 1e-9) || off, rest[i]) < 1e-3, `${name}: copy ${i} jumps as it lands`);
      // (over a mirror of the plane and of the disc it is seen from where it stands upright on the side between the two: before that it lies under the one that it turns from. On the globe upright is
      // inside the ball, where the eye looks past the tile: there it comes out from under it like any other)
      const from = rest.findIndex((g, j) => { const now = copies.depth(j) === copies.depth(i) - 1 && copies.at(j, leaves); return now && o.ways.some((w) => apart(mul(g, w.g), rest[i]) < 1e-5 && ((w.mirror && plane.kappa >= 0) || apart(now, off) < 1e-3)); });
      assert.ok(from >= 0, `${name}: copy ${i} comes from no neighbour`);
      assert.ok(firstWhere((t) => copies.at(from, t) === rest[from]) <= lands, `${name}: copy ${i} is at rest before copy ${from}, which it hangs on`);
      // on its way it goes everywhere, and never at a stroke
      let was = off;
      for (let k = 1; k <= 300; k++) { const now = copies.at(i, leaves + ((lands - leaves) * k) / 300); assert.ok(now.every(Number.isFinite)); assert.ok(apart(was, now) < 0.35, `${name}: copy ${i} goes ${apart(was, now).toFixed(2)} in a three hundredth of its way`); was = now; }
    }
  }
});

test('the picture draws back for them in one even pull, and has room for each by the time it lands', () => {
  for (const name of ['oo', '237', '*642', '532']) for (const pole of [1, 0]) {
    const { o } = opening(name, pole), { plane, copies, ring } = o, N = 100;
    if (plane.kappa < 0 && !pole) continue;
    // (a tile that is larger than the disc's last pixels allow is drawn a little smaller while it is alone)
    let was = copies.grown(0);
    assert.ok(Math.abs(was - o.size) < 0.25 * o.size && Math.abs(copies.grown(1) - 1) < 1e-9, `${name}: from ${was} for ${o.size} to ${copies.grown(1)}`);
    for (let k = 1; k <= N; k++) { const now = copies.grown(k / N); if (o.size > 1.05) assert.ok(now <= was + 1e-9, `${name}: it comes nearer at ${k / N}`); assert.ok(Math.abs(Math.log(now / was)) < 0.09, `${name}: ${was} to ${now} at a stroke`); was = now; }
    for (let k = 5; k <= N; k += 5) {
      let far = 0;
      for (let i = 0; i < copies.count; i++) if (copies.at(i, k / N) === copies.at(i, 1)) for (const p of ring) { const d = plane.dist(O, plane.unit(mul3(copies.at(i, 1), p))); far = Math.max(far, plane.kappa < 0 ? Math.sin(Math.min(d, Math.PI / 2)) : seenFar(d, pole)); }
      assert.ok(far * copies.grown(k / N) < 1.07, `${name}, pole ${pole}: at ${k / N} they go out to ${(far * copies.grown(k / N)).toFixed(3)} of the picture`);
    }
  }
});

test('at the ends of its sliders a surface opens, every place on one copy and with numbers that a card can hold', () => {
  const hold = (o, says) => { for (const t of [1, 0.82, 0.52, 0.21, 0]) for (let i = 0; i < o.copies.count; i++) { const g = o.copies.at(i, t); if (g) assert.ok(g.every((v) => Math.abs(v) <= 1e5), says); } };
  for (const [name, ...ends] of [['oo', [0.6, 0.5], [7, -0.3]], ['oo', [7, 0.49], [7, 0.49]], ['oo', [0.6, -0.45], [0.6, -0.45]], ['ooo', [7, 0.5], [0.6, 0], [7, -0.3]], ['o33', [7, 0.5]], ['***', [0.6, 0], [7, 0], [7, 0]]]) {
    const model = makeModel(name), says = `${name} at ${ends.map((e) => e.join('/')).join(', ')}`;
    cutsOf(model).forEach((c, i) => { setLen(model, c.id, ends[i][0]); if (c.hasTwist !== false) setTw(model, c.id, ends[i][1]); });
    const { o } = openedOf(model);
    assert.ok(o && o.copies.count > 1 && o.copies.count <= 700, says);
    hold(o, says);
    const { none, two, far } = covered(o);
    assert.ok(far > 2 && none + two <= 3, `${says}, out to ${far.toFixed(1)}: ${none} of 150 on none, ${two} on two`);
  }
});

test('where the numbers of a tile give out it does not open, and the sheet of paper does', () => {
  // (with the joint between its handles at an end as well, which has a slider once a cut has been made anew. The copies lay on one another there by scores, and most of the disc on none: three hundred of four hundred places)
  for (const [len, tw, opens] of [[0.6, 0.45, false], [2, 0.45, true], [4, 0.45, true], [7, 0.49, false], [12.5, 0.49, false]]) {
    const model = makeModel('oo'), say = console.error;
    // (set behind the page's back, which keeps the place of the surface that is looked at near)
    for (const c of Object.values(model.st.cuts)) Object.assign(c, { len, tw });
    refresh(model);
    console.error = () => {};
    try { while (makeSome(model, Infinity)); } finally { console.error = say; }
    const o = openOf(model);
    assert.notEqual(o, undefined, `${len}, ${tw}: it is still being made`);
    assert.equal(!!o, opens, `${len}, ${tw}`);
    if (o) { const { none, two } = covered(o); assert.ok(none + two <= 3, `${len}, ${tw}: ${none} of 150 on none, ${two} on two`); }
  }
});

test('nor does one that comes by an address with every cut about 12 long, and it says so soon', () => {
  // (no slider makes such cuts, but a hand can type them. The border came in thousands of pieces, and the page was at work on it for minutes)
  for (const len of [11.5, 12, 12.5]) {
    const typed = makeModel('oo'), say = console.error;
    for (const c of Object.values(typed.st.cuts)) Object.assign(c, { len, tw: 0.49 });
    refresh(typed);
    const model = decode(encode(typed)), begun = process.cpuUsage().user;
    console.error = () => {};
    try { while (makeSome(model, 100)) assert.ok(process.cpuUsage().user - begun < 2e7, `${len}: still at it after 20 s of the processor`); } finally { console.error = say; }
    assert.equal(openOf(model), null, `${len}`);
  }
});
