// The pieces of a cut body apart: every cut opens as wide everywhere, nothing goes through anything else, and a cut in a plane parts the body into two that stay as they are (body-spread.js).
// (On the first body-cut.js, whose pieces moved apart as they were, the first of these failed, and the last, where nothing opened: a reader's tries of Thu 24 Dec 2026.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mul } from '../src/hyp.js';
import { doCut, doJoin, makeModel, preview, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { cloneState, geometry, keyOf } from '../src/tree.js';
import { bodyAfter, bodyFor } from '../src/body-map.js';
import { cutBody, numbersOn, shownCuts, spreadOf, standAt } from '../src/body-cut.js';

const p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const kept = new Map(), bodies = new Map();
/** The cuts that the page has for a surface as it opens: [{ a, b, len }], about each two of its ends. */
function cutsOf(m) {
  const ends = new Map(m.st.pants.flat().filter((e) => e.k === undefined && !e.twin && (e.f !== undefined || m.st.cuts[e.c].o !== undefined)).map((e) => [keyOf(e) + (e.s ?? ''), e.f !== undefined ? { f: e.f } : { c: e.c, s: e.s }])), list = [...ends.values()];
  return list.flatMap((a, i) => list.slice(i + 1).flatMap((b) => { try { const v = preview(m, a, b); return v.ok ? [{ a, b, len: v.len }] : []; } catch { return []; } }));
}
/** { m, C, id }: a surface cut once by a curve so long, the first of them, and its body opened; id: that cut's number. */
function cutBy(sig, long) {
  const key = `${sig} ${long}`;
  if (!kept.has(key)) {
    if (!bodies.has(sig)) bodies.set(sig, bodyFor(makeModel(parseSignature(sig))));
    const m = makeModel(parseSignature(sig)), before = { ...m }, { a, b } = cutsOf(m).find((x) => Math.abs(x.len - long) < 0.01), { id } = doCut(m, a, b);
    kept.set(key, { m, id: Number(id), C: cutBody(bodyAfter(bodies.get(sig), before, m), m) });
  }
  return kept.get(key);
}

/** How far the point p is from the closed line L. */
const toLine = (p, L) => { let best = Infinity; L.forEach((a, i) => { const u = sub(L[(i + 1) % L.length], a), w = sub(p, a), t = Math.max(0, Math.min(1, dot(w, u) / (dot(u, u) || 1))); best = Math.min(best, len(sub(w, u.map((x) => t * x)))); }); return best; };
/** The sharpest turn of a closed line, in degrees, from the way in to the way out, each a hundredth of it long. */
function sharpest(L) {
  const n = L.length, l = L.map((p, i) => len(sub(L[(i + 1) % n], p))), step = l.reduce((a, b) => a + b, 0) / 100, from = (i, way) => { let gone = 0, j = i; while (gone < step) { const next = (j + way + n) % n; gone += l[way > 0 ? j : next]; j = next; } return sub(L[j], L[i]); };
  return Math.max(...L.map((_, i) => { const a = from(i, 1), b = from(i, -1); return (Math.acos(Math.max(-1, Math.min(1, -dot(a, b) / (len(a) * len(b))))) * 180) / Math.PI; }));
}
/** The pairs of triangles that go through each other with the body so far apart: { other, own }, of two pieces and of one. (Those that share a point are left out.) */
function through(C, apart) {
  const pos = standAt(C, C.open, apart, new Float64Array(3 * C.n)), { size } = C.base, m = C.triTile.length, cell = 0.05 * size, grid = new Map(), done = new Set(), out = { other: 0, own: 0 }, at = (j) => [0, 1, 2].map((k) => p3(pos, C.tri[3 * j + k]));
  const lo = new Float64Array(3 * m), hi = new Float64Array(3 * m);
  for (let j = 0; j < m; j++) {
    const v = at(j);
    for (let q = 0; q < 3; q++) { lo[3 * j + q] = Math.min(v[0][q], v[1][q], v[2][q]); hi[3 * j + q] = Math.max(v[0][q], v[1][q], v[2][q]); }
    if (Math.max(...[0, 1, 2].map((q) => hi[3 * j + q] - lo[3 * j + q])) < 0.004 * size) continue;
    const [a, b] = [lo, hi].map((A) => [0, 1, 2].map((q) => Math.floor(A[3 * j + q] / cell)));
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(j); }
  }
  const goes = (p, q, [a, b, c]) => { const e = sub(b, a), f = sub(c, a), d = sub(q, p), h = cross(d, f), det = dot(e, h); if (Math.abs(det) < 1e-18) return false; const s = sub(p, a), u = dot(s, h) / det, w = cross(s, e), v = dot(d, w) / det, t = dot(f, w) / det; return u > 1e-9 && v > 1e-9 && u + v < 1 - 1e-9 && t > 1e-9 && t < 1 - 1e-9; };
  for (const L of grid.values()) for (let x = 0; x < L.length; x++) for (let y = 0; y < x; y++) {
    const i = Math.min(L[x], L[y]), j = Math.max(L[x], L[y]);
    if ([0, 1, 2].some((q) => lo[3 * i + q] > hi[3 * j + q] || lo[3 * j + q] > hi[3 * i + q]) || [0, 1, 2].some((k) => [0, 1, 2].some((q) => C.node[C.tri[3 * i + k]] === C.node[C.tri[3 * j + q]]))) continue;
    const A = at(i), B = at(j);
    if (done.has(i * 2097152 + j) || ![0, 1, 2].some((k) => goes(A[k], A[(k + 1) % 3], B) || goes(B[k], B[(k + 1) % 3], A))) continue;
    done.add(i * 2097152 + j);
    if (C.open.piece[i] === C.open.piece[j]) out.own++; else out.other++;
  }
  return out;
}

test('a cut opens as wide everywhere, wherever it goes on the body, and no part goes through another', () => {
  for (const [sig, long, turn] of [['oo', 6.42, 20], ['ooo', 9.16, 20], ['ooo', 8.59, 20], ['o33', 5.26, 30], ['oo33', 7.11, 60], ['3333', 3.85, 20], ['2345', 3.8, 30]]) {
    const { C, id } = cutBy(sig, long), open = standAt(C, C.open, 1, new Float64Array(3 * C.n)), rims = C.sides.filter((s) => s.c === id).map((s) => s.rim.map((i) => p3(open, i)));
    const gaps = rims.flatMap((L, k) => L.map((p) => toLine(p, rims[1 - k]) / C.open.gap));
    assert.ok(Math.min(...gaps) > 0.93 && Math.max(...gaps) < 1.15, `${sig}, ${long} long: the gap is from ${Math.min(...gaps)} to ${Math.max(...gaps)}`);
    for (const L of rims) assert.ok(sharpest(L) < turn, `${sig}, ${long} long: a rim turns by ${sharpest(L)} degrees`);
    for (const apart of [0.3, 1]) { const { other, own } = through(C, apart); assert.ok(other === 0 && own < 5, `${sig}, ${long} long, ${apart} apart: ${other} pairs of triangles of two pieces and ${own} of one`); }
  }
});

test('a cut in a plane parts the body into two that stay as they are; a cut that is not among those to open stays shut', () => {
  // (the spikes of iiii hang on the rest by a narrow neck: when it was told until little was left of the pulls, and no longer, they stayed behind by .39 of the gap)
  for (const [sig, long, as] of [['oo', 3.6, 0.02], ['iiii', 3.53, 0.05]]) {
    const { C, id } = cutBy(sig, long), { D, pieceOf, gap } = spreadOf(C, { cuts: [id] }), mean = [[0, 0, 0, 0], [0, 0, 0, 0]], piece = (i) => pieceOf[C.tiles.list[C.tile[i]].y], used = new Set(C.tri);
    for (const i of used) { const s = mean[piece(i)]; p3(D, i).forEach((v, k) => { s[k] += v; }); s[3]++; }
    const [a, b] = mean.map((s) => s.slice(0, 3).map((v) => v / s[3]));
    assert.ok(Math.abs(len(sub(a, b)) - gap) < 0.02 * gap, `${sig}: the pieces are ${len(sub(a, b)) / gap} of the gap apart`);
    let off = 0;
    for (const i of used) off = Math.max(off, len(sub(p3(D, i), piece(i) ? b : a)));
    assert.ok(off < as * gap, `${sig}: a point goes ${off / gap} of the gap elsewhere than its piece`);
    for (const s of C.sides) if (s.c !== id) s.rim.forEach((i, k) => assert.ok(len(sub(p3(D, i), p3(D, C.sides[s.other].rim[k]))) < 1e-12));
  }
});

test('all cuts open together as each of them does alone, whatever was asked before', () => {
  // (the page opens a new cut by itself while the ones before it stand open; and how they stand is not to hang on which came first)
  for (const [sig, long] of [['oo', 6.42], ['ooo', 8.59], ['o33', 5.26], ['oo33', 7.11]]) {
    const { m, C } = cutBy(sig, long), all = shownCuts(m.st), alone = all.map((c) => spreadOf(C, { cuts: [c] }).D), most = (D) => { let off = 0; for (let i = 0; i < C.n; i++) off = Math.max(off, len(sub(p3(D, i), p3(C.open.D, i)))); return off / C.open.gap; };
    assert.ok(all.length > 1);
    const sum = most(alone.reduce((a, b) => a.map((v, k) => v + b[k]))), again = most(spreadOf(C, { cuts: all }).D);
    assert.ok(sum < 2e-3 && again < 2e-3, `${sig}, ${long} long: ${sum} of the gap elsewhere than the ${all.length} cuts alone, ${again} when asked again`);
  }
});

test('a cut about two cone points of order 2 opens too: a slit from the one to the other', () => {
  // (the pair of pants between them is a segment there, and has nothing of the surface; with a Twist the cone points are not where the hexagons meet the cut)
  for (const [sig, long] of [['22222', 2.12], ['22222', 3.23], ['2223', 1.92], ['o2222', 3.68]]) {
    const { m, C, id } = cutBy(sig, long), side = C.sides.find((s) => s.c === id && s.rim.length), other = C.sides[side.other], open = standAt(C, C.open, 1, new Float64Array(3 * C.n)), n = side.rim.length;
    assert.ok(shownCuts(m.st).includes(id) && n > 40 && other.rim.length === 0 && side.lips.length === n, `${sig}, ${long} long: ${n} points`);
    const far = side.rim.map((i, k) => { assert.equal(C.twin[side.lips[k]], C.twin[i]); return len(sub(p3(open, i), p3(open, side.lips[k]))) / C.open.gap; }), shut = far.flatMap((x, k) => (x === 0 ? [k] : []));
    assert.equal(shut.length, 2, `${sig}: the lips meet at ${shut}`);
    assert.ok(Math.abs(Math.max(...far) - 1) < 0.1, `${sig}, ${long} long: it opens by ${Math.max(...far)}`);
    // a white cuff on either lip, and its number in the middle of it, on both
    assert.ok(side.count > n / 2);
    const { points } = numbersOn(C).find((x) => x.c === id);
    assert.ok(points[0] !== points[1] && len(sub(p3(open, points[0]), p3(open, points[1]))) > 0.9 * C.open.gap);
  }
});

/** The same surface with the same picture, told as its own mirror image: the back of each pair of pants is its front, and every Twist goes the other way. */
function mirrored(m) {
  const st = cloneState(m.st);
  for (const cut of Object.values(st.cuts)) if (cut.tw) cut.tw = -cut.tw;
  st.view = mul(m.st.view, m.geo.hex[st.root].refl[2]);
  return { ...m, st, geo: geometry(st) };
}
/** For each open cut the share of its rims' points that do not go back into their own piece. */
function astray(C) {
  const { X, tri, node, sides, open: { D } } = C, into = new Map(sides.flatMap(({ rim }) => rim.map((i) => [node[i], [0, 0, 0]])));
  for (let j = 0; j < tri.length; j++) { const w = into.get(node[tri[j]]), a = j - (j % 3); if (w) for (let k = 0; k < 3; k++) w[k] += X[3 * tri[a] + k] + X[3 * tri[a + 1] + k] + X[3 * tri[a + 2] + k] - 3 * X[3 * tri[j] + k]; }
  return sides.filter((side) => side.rim.length).map(({ rim, lips, other }) => rim.filter((i, k) => dot(sub(p3(D, i), p3(D, (lips ?? sides[other].rim)[k])), into.get(node[i])) < 0).length / rim.length);
}

test('either side of a cut goes back into its own piece, also where the page tells the surface as its own mirror image', () => {
  // (the page does so where it comes to stand on an image of a tile: its view turns the plane over then. The rims were told backwards, and the two sides of every cut went into each other)
  for (const [sig, k] of [['oo', 2], ['2223', 0], ['o2222', 0], ['o**', 0]]) {
    const m = makeModel(parseSignature(sig)), first = bodies.get(sig) ?? bodyFor(m);
    // (with a Twist a surface is not its own mirror image)
    if (m.st.cuts[1].vis) setTw(m, 1, 0.1);
    const before = { ...m }, { a, b } = cutsOf(m)[k];
    doCut(m, a, b);
    const [A, B] = [m, mirrored(m)].map((after) => { const body = bodyAfter(first, before, after); assert.ok(!body.afresh); return cutBody(body, after); });
    for (const [name, C] of [['as it is', A], ['as its mirror image', B]]) assert.ok(astray(C).every((x) => x < 0.1), `${sig}, ${name}: ${astray(C)} of the rims go astray`);
    assert.ok(A.tiles.hand === 1 && B.tiles.hand === -1 && Math.abs(B.n / A.n - 1) < 0.01, `${sig}: ${A.n} points, and ${B.n}`);
  }
  // (so it was found: a cut of o2222 made and joined again, and then one about two of its cone points)
  const m = makeModel(parseSignature('o2222')), cut = (B, long) => { const before = { ...m }, { a, b } = cutsOf(m).find((x) => Math.abs(x.len - long) < 0.005), { id } = doCut(m, a, b); return { id, B: bodyAfter(B, before, m) }; }, one = cut(bodies.get('o2222'), 6.91);
  doJoin(m, one.id);
  assert.ok(astray(cutBody(cut(one.B, 1.84).B, m)).every((x) => x < 0.1));
});
