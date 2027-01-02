import test from 'node:test';
import assert from 'node:assert/strict';
import { tileOf, spinorOf, surfaceArea } from '../src/pane.js';
import { makeModel, parseSignature, cutsOf, piecesOf, doCut, setTw, setLen, settle, pan, shift } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { apply, inv, mul, dist, rot, tx } from '../src/hyp.js';
import { signatureOf } from '../src/vendor/sym/orbifold.js';
import { psuToSO21, GH } from '../src/vendor/psu.js';
import { rng } from './support.js';

// His ask, Sun 29 Nov 2026: "For the Poincaré disk, reuse the poincare visualizer developed in
// https://spacesheep.dev/@yaroslavvb/two-features-two-handles page". That pane takes one convex tile with its edges
// glued in pairs; pane.js cuts it out of this page's tiling.

/** How many of a tile's edges are not carried onto their partner by their gluing. */
function unglued(T) {
  const { D, A } = T, n = D.n;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const e = D.edges[i], gi = inv(A.maps[i]), a = apply(gi, D.verts[i]), b = apply(gi, D.verts[(i + 1) % n]);
    if (e.mirror) { if (dist(a, D.verts[i]) > 1e-6 || dist(b, D.verts[(i + 1) % n]) > 1e-6) bad++; continue; }
    const u = D.verts[e.to], v = D.verts[(e.to + 1) % n];
    if (!(e.rev ? dist(a, u) < 1e-6 && dist(b, v) < 1e-6 : dist(a, v) < 1e-6 && dist(b, u) < 1e-6)) bad++;
  }
  return bad;
}
const convex = (T) => { const v = T.D.verts, n = v.length; for (let i = 0; i < n; i++) if (GH.angle(v[i], v[(i + n - 1) % n], v[(i + 1) % n]) > Math.PI + 1e-7) return false; return true; };

test('a motion read as the pane\'s spinor is that motion, near and far, turned over or not', () => {
  const R = rng(5);
  for (let k = 0; k < 300; k++) {
    let M = mul(mul(rot(R() * 6.28), tx(R() * 9)), rot(R() * 6.28));
    if (k % 3 === 0) M = mul(M, [1, 0, 0, 0, -1, 0, 0, 0, 1]);
    const B = psuToSO21(spinorOf(M));
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(B[i] - M[i]) < 1e-11 * (1 + Math.abs(M[8])), `entry ${i} of a motion ${Math.acosh(M[8]).toFixed(1)} away`);
  }
});

test('every surface has its tile: convex, of the surface\'s own area, every edge carried onto its partner', () => {
  const want = { '3333': 10, o33: 14, oo: 18, ooo: 30, oooo: 42 };
  for (const text of ['3333', '2345', '23456', '234567', '22222222', 'o33', 'oo', 'o2222', 'ooo', 'oooo', 'oo2222', '333*', 'o*', '23**', '33*23', '333*4', 'o*22', '2*2*2', '22*2*2', '***']) {
    const m = makeModel(parseSignature(text)), T = tileOf(m);
    assert.ok(T, text + ': a tile');
    assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - surfaceArea(m)) < 1e-4, text + ': of the surface\'s area');
    assert.equal(unglued(T), 0, text + ': every edge on its partner');
    assert.ok(convex(T), text + ': convex');
    assert.ok(dist(T.p0, [0, 0, 1]) < 2.5, text + ': about a point of the pair of pants the picture stands on');
    // it is handed over in its own frame: that point at the origin, every corner within reach, C and Ci each other's inverse
    assert.ok(dist(apply(T.C, T.p0), [0, 0, 1]) < 1e-9 && dist(T.D.at, [0, 0, 1]) < 1e-12 && dist(apply(T.Ci, apply(T.C, [0.3, 0.4, Math.sqrt(1.25)])), [0.3, 0.4, Math.sqrt(1.25)]) < 1e-9, text);
    assert.ok(Math.max(...T.D.verts.map((v) => dist(v, [0, 0, 1]))) < 6, text + ': near its frame\'s origin');
    if (want[text]) assert.equal(T.n, want[text], text + ': edges');
    // analyse() reads the surface back off the gluings
    const sig = signatureOf(T.A), s = parseSignature(text);
    assert.equal(sig.o, s.handles, text);
    assert.deepEqual(sig.cones.slice().sort(), s.orders.slice().sort(), text);
    assert.equal(sig.stars.length, s.mirrors.length, text);
  }
});

test('the pattern is the same under every gluing of the tile: a mark carried across an edge lands on a mark of its kind', () => {
  for (const text of ['3333', '23456', 'o33', 'oo', '333*', '33*23']) {
    const m = makeModel(parseSignature(text)), T = tileOf(m), sc = scene(m, 6.4);
    const marks = sc.cones.map((c) => ['f' + c.f, c.p]).concat((sc.rows || []).map((r) => ['c' + r.c + (r.s ? '+' : '-'), r.p]), (sc.corners || []).map((c) => ['k' + c.k, c.p]));
    const near = marks.filter(([, p]) => p[2] < Math.cosh(2.4));
    assert.ok(near.length >= 1, text);
    for (const g of T.A.maps) for (const [k, p] of near) {
      const q = apply(T.Ci, apply(g, apply(T.C, p)));                    // (the gluing, in the picture)
      if (q[2] > Math.cosh(5.6)) continue;
      assert.ok(marks.some(([kk, pp]) => kk === k && dist(pp, q) < 1e-6), `${text}: ${k} carried across an edge is a ${k}`);
    }
  }
});

test('cut, slid and stood elsewhere, a surface still has its tile (and where none is found, the page is told)', () => {
  const R = rng(11);
  let tiles = 0, none = 0;
  for (const text of ['33333', '2345', 'o33', 'oo', 'o2222', '333*', '33*23', 'ooo']) {
    for (let trial = 0; trial < 6; trial++) {
      const m = makeModel(parseSignature(text));
      for (let k = 0; k < 2; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; const i = Math.floor(R() * open.ends.length), j = (i + 1 + Math.floor(R() * (open.ends.length - 1))) % open.ends.length; try { doCut(m, open.ends[i], open.ends[j]); } catch { /* the shape is as it is */ } }
      for (const c of cutsOf(m)) { if (c.mir === undefined) setTw(m, c.id, R() - 0.5); setLen(m, c.id, Math.max(1, c.len * (0.85 + 0.35 * R()))); }
      pan(m, [0, 0], [0.5 * (R() - 0.5), 0.5 * (R() - 0.5)]); settle(m);
      const T = tileOf(m);
      if (!T) { none++; continue; }
      tiles++;
      assert.equal(unglued(T), 0, text + ': every edge on its partner');
      assert.ok(convex(T), text + ': convex');
      assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - surfaceArea(m)) < 1e-4, text);
      assert.ok(dist(T.D.at, [0, 0, 1]) < 1e-12, text + ': in its own frame');
    }
  }
  assert.ok(tiles >= 44 && none <= 4, `${tiles} tiles, ${none} shapes without one`);
});

// (until Sat 2 Jan 2027 a polygon whose area was wrong by a fifty-thousandth passed for the tile. About the middle pair of ooo one was made that lacked a sliver of 5e-6: two edges too few, and two of the others 2.5e-3 beside their
// partners. Of 480 tiles over the catalog, each surface stood on by six of its places, that was the only one)
test('on whichever of its pairs of pants the picture stands, a surface has all of its tile, to the last sliver', () => {
  for (const text of ['oo', 'ooo', 'oooo', 'oox', 'ooo2', 'o2222', '3333', '22222']) for (let y = 0; y < makeModel(parseSignature(text)).st.pants.length; y++) {
    const m = makeModel(parseSignature(text)), c = apply(m.geo.M[y], m.geo.hex[y].centre), far = Math.hypot(c[0], c[1]);
    if (far > 1e-9) { const a = Math.atan2(-c[1], -c[0]); shift(m, mul(rot(a), mul(tx(Math.asinh(far)), rot(-a)))); settle(m); }
    const T = tileOf(m); assert.ok(T && unglued(T) === 0, `${text} on the pair ${y}: every edge on its partner`);
    assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - surfaceArea(m)) < 1e-7, `${text} on the pair ${y}: ${Math.abs(GH.area(T.D.verts)) - surfaceArea(m)} of its area is wanting`);
  }
});
