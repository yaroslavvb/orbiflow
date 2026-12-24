// The body's sheet and its ends: what is sewn to what, on every kind of surface; a picture that has been moved, a card's slider in his hand; every end with its name, and a tap that says the right one.
// (What a reader of the first body-cut.js found wrong, Thu 24 Dec 2026: each of these failed then.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, footOn, inv, mdot, mul, unitPt } from '../src/hyp.js';
import { decode, doCut, endTokens, makeModel, pan, preview, setLen, setTw, settle } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { areaOfState, keyOf } from '../src/tree.js';
import { closedBody } from '../src/body-mesh.js';
import { bodyAfter, bodyFor, createTiles, fits, inHexagons, placesOf, standOn } from '../src/body-map.js';
import { cutBody, endAt, loopOn, namesOn, standAt } from '../src/body-cut.js';
import { sidesOver } from '../src/body-tiles.js';
import { createHypPillowMesh, hypPillowDomain } from '../src/hyp-pillow-domain.js';
import { printedUnfold } from '../src/printed-unfold.js';

const HIS = 'k=oo&p=Abc.acB&c=2_0_1_o0/2_-0.11_2_o1/4.78619_0_3';
const p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
/** Every end of the surface, by its key, as the page's Cut takes it. */
const endsOf = (m) => new Map(m.st.pants.flat().filter((e) => e.k === undefined && !e.twin && (e.f !== undefined || m.st.cuts[e.c].o !== undefined || m.st.cuts[e.c].mir !== undefined || m.st.cuts[e.c].cross !== undefined || m.st.cuts[e.c].open)).map((e) => [keyOf(e), e]));
/** The sides of a mesh's triangles that nothing is sewn to, but for those between two points that are one. */
const alone = ({ tri, n, X }, one) => [...sidesOver(tri, n, one)].flatMap((o, i) => { const a = tri[i], b = tri[i % 3 === 2 ? i - 2 : i + 1]; return o < 0 && one[a] !== one[b] ? [dist3(p3(X, a), p3(X, b))] : []; });
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How long each of the rings is that those sides make, end to end. */
function openRings({ tri, n, X }, one) {
  const to = new Map(), find = (a) => { while (to.has(a)) a = to.get(a); return a; }, long = new Map();
  const sides = [...sidesOver(tri, n, one)].flatMap((o, i) => { const a = tri[i], b = tri[i % 3 === 2 ? i - 2 : i + 1]; return o < 0 && one[a] !== one[b] ? [[one[a], one[b], dist3(p3(X, a), p3(X, b))]] : []; });
  for (const [a, b] of sides) if (find(a) !== find(b)) to.set(find(a), find(b));
  for (const [a, , l] of sides) long.set(find(a), (long.get(find(a)) || 0) + l);
  return [...long.values()];
}

test('the sheet is sewn as the pattern has it, whatever ends the surface has, and is whole again when the hexagons are cut out of it', () => {
  // each cusp's tip is left open by the page's figure, by one small ring, of however many sides; a mirror and a funnel end the sheet. ox and oxx pass through themselves at the
  // cross-cap
  for (const [sig, tips] of [['iii', 3], ['oii', 2], ['oiii', 3], ['o3i', 1], ['o222', 0], ['oxx', 0], ['oo', 0], ['oo33', 0], ['oooo33', 0], ['3333', 0], ['22222', 0]]) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m), { base } = B;
    for (const [mesh, one, what] of [[base, base.weld, 'the closed body'], [B, B.twin, 'the body on its reference']]) {
      const rings = openRings(mesh, one);
      assert.equal(rings.length, tips, `${sig}: ${what}`);
      for (const l of rings) assert.ok(l < 0.15, `${sig}: ${what} is open along ${l.toFixed(3)}`);
    }
  }
});

test("the rim of a hole with a mirror stays on the mirror's line, wherever he cuts, in the body that is carried on and in the one that an address is opened with", () => {
  // (oo* cut about c and an end of a handle, 5.59 long: a line beside the cut passes close by the rim, and the knife drew the points of the rim onto it)
  for (const [a, b] of [['a', 'c'], ['B', 'c'], ['a', 'b']]) {
    const m = makeModel(parseSignature('oo*')), first = bodyFor(m), before = { ...m }, { end } = endTokens(m);
    doCut(m, end(a), end(b));
    for (const [name, B] of [['carried on', bodyAfter(first, before, m)], ['opened', bodyFor(m)]]) {
      const { st, geo } = B.ref, rim = new Set(sidesOver(B.tri, B.n, B.twin).reduce((all, o, i) => (o < 0 && B.twin[B.tri[i]] !== B.twin[B.tri[i % 3 === 2 ? i - 2 : i + 1]] ? [...all, B.tri[i], B.tri[i % 3 === 2 ? i - 2 : i + 1]] : all), []));
      let off = 0;
      for (const i of rim) { const { y, M } = B.tiles.list[B.tile[i]], q = apply(inv(M), p3(B.P, i)); off = Math.max(off, Math.min(...st.pants[y].map((e, k) => (e.c !== undefined && st.cuts[e.c].mir !== undefined ? Math.abs(mdot(q, geo.hex[y].end[k].n)) : Infinity)))); }
      assert.ok(rim.size > 30 && off < 1e-8, `${a}${b}, ${name}: ${rim.size} points, the farthest ${off} from the mirror`);
    }
  }
});

test('a cross-cap is lit by its own outside on either side of the line where it passes through itself', () => {
  // (there the sheet comes back with its other side out. Its two sides lit as one, the light along the line came to nothing: a bright wedge, and a black triangle beside it. Then it is 1.2, 0.65, 4.4 and
  // 3.3 % of these. The creases of a painted figure alone, o33 has no cross-cap, are 0.35 %)
  for (const [sig, most] of [['oxx', 0.006], ['ox', 0.004], ['xxx', 0.02], ['2xx', 0.01]]) {
    const { X, N, tri } = bodyFor(makeModel(parseSignature(sig)));
    let beside = 0, all = 0;
    for (let j = 0; j < tri.length; j += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p3(X, tri[j + k])), u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      // (seen from outside the triangles run clockwise: they are counter-clockwise in the pattern)
      all += l;
      if ([0, 1, 2].some((k) => -n.reduce((s, x, q) => s + x * N[3 * tri[j + k] + q], 0) < Math.SQRT1_2 * l)) beside += l;
    }
    assert.ok(beside < most * all, `${sig}: ${((100 * beside) / all).toFixed(2)} % of it is lit from more than 45 degrees beside`);
  }
});

test('the body is the figure that the page shows when he presses Cut: its cushion where the surface has cone points alone', () => {
  for (const sig of ['3333', '22222', '2223', '2345', '222222']) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m), { base } = B, page = createHypPillowMesh(hypPillowDomain(m)).at(1);
    assert.deepEqual([base.id, base.stand, base.size], ['hyp-pillow', printedUnfold(m).stand, 1], sig);
    assert.deepEqual(Array.from(base.sheet.X), Array.from(page.pos), sig);
    // (and it stays that figure after a cut of his)
    const [a, b] = [...endsOf(m).values()], before = { ...m };
    assert.ok(preview(m, a, b).ok, sig);
    doCut(m, a, b);
    assert.equal(bodyAfter(B, before, m).base.sheet, base.sheet, sig);
  }
  for (const [sig, id, stand] of [['oo', 'double', 0], ['ooo', 'triple', -Math.PI / 2], ['o33', undefined, undefined]]) { const { base } = bodyFor(makeModel(parseSignature(sig))); assert.deepEqual([base.id, base.stand], [id, stand], sig); }
});

test('a place on a pair of pants that is squeezed to a segment is told by a hexagon beside it', () => {
  // (about two cone points of order 2 a pair of pants is a segment, and holds nothing. After some cuts the hexagons on either side of it are told a millionth apart, and a place in between was taken to
  // lie in the segment: on o2222 the page threw there, Thu 24 Dec 2026)
  const { st, geo } = makeModel('o2222'), y = geo.hex.findIndex((H) => H.flat), H = geo.hex[y];
  // (every other hexagon ends 4e-6 before the cut that it shares with that segment)
  const short = geo.hex.map((K, k) => (K.flat ? K : { ...K, sides: K.sides.map((s) => (s.cuff !== undefined && st.pants[k][s.cuff].c === st.pants[y].find((e) => e.c !== undefined).c ? { ...s, n: footOn(K.centre, s.n).map((v, i) => s.n[i] - 4e-6 * v) } : s)) }));
  const tiles = createTiles({ ...geo, hex: short }, y, 0), [a, b] = H.end.filter((e) => e.kind === 'cone').map((e) => e.P);
  for (const p of [[1, 1], [1, 3], [5, 1]].map(([u, v]) => unitPt(a.map((x, i) => u * x + v * b[i])))) {
    const found = tiles.find(p, 0);
    assert.ok(!tiles.list[found].flat && tiles.beyond(found, p) < 2e-5);
  }
});

test('on a surface with many handles the mesh is cut along each line once', () => {
  // (seven: the page's own map lays the last pairs of pants of the back a hundredth off, and the tiles were met by ways that came out as far from each other)
  const m = makeModel(parseSignature('ooooooo')), B = bodyFor(m), C = cutBody(B, m);
  assert.equal(alone(B, B.twin).length, 0);
  // where the pieces part, the two sides of an edge are the two rims of a cut
  const rims = new Set(C.sides.flatMap((s) => s.rim.map((i) => C.twin[i]))), at = new Map();
  let parted = 0;
  C.tri.forEach((i) => { const d = p3(C.open.D, i), o = at.get(C.twin[i]); if (!o) at.set(C.twin[i], d); else if (!rims.has(C.twin[i]) && dist3(o, d) > 1e-3) parted++; });
  assert.equal(parted, 0);
  for (const s of C.sides) assert.ok(s.rim.length > 24 && s.rim.length < 80, `the rim of cut ${s.c} has ${s.rim.length} points`);
});

test('a surface that is one pair of pants, with no cut and no rim, has a body', () => {
  for (const sig of ['23i', '24i', 'iii', '237', '334']) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m);
    assert.ok(B && B.triTile.length > 1000, sig);
  }
});

test('the picture may be moved: the page then stands on another pair of pants, and the print on the body is what it was', () => {
  for (const address of [HIS, 'k=ooo', 'k=o33']) {
    const m = decode(address), B = bodyFor(m), stood = new Set([m.st.root]);
    for (const [x, y] of [[-0.7, 0], [0.7, 0], [0, -0.7], [0, 0.7], [0.5, 0.5], [0.8, -0.3]]) {
      pan(m, [0, 0], [x, y]); settle(m); stood.add(m.st.root);
      // each point, where the body has it in the picture: is that the place in its hexagon that it shows?
      const { places, home } = placesOf(B, m, { places: new Float64Array(3 * B.n) }), Q = inHexagons(B, m), W = mul(m.st.view, home), tiles = createTiles(m.geo, m.st.root, 0, m.geo.M[m.st.root]);
      let t = 0;
      for (let i = 0; i < B.n; i += 97) {
        const p = unitPt(apply(W, p3(places, i))), { y: pants, par } = B.tiles.list[B.tile[i]];
        t = tiles.find(p, t);
        const near = [t, ...tiles.next(t).map((x) => x.id)].flatMap((id) => [id, ...tiles.next(id).map((x) => x.id)]), off = Math.min(...near.map((id) => { const x = tiles.list[id]; return x.y === pants && x.par === par ? dist(apply(inv(x.M), p), p3(Q, i)) : Infinity; }));
        assert.ok(off < 1e-5, `${address}, drawn by ${x}, ${y}: point ${i} is ${off} from its place`);
      }
    }
    assert.ok(address !== 'k=ooo' || stood.size > 1);
  }
});

test('the page may make a cut ready on a copy of the model, before he presses: it is the cut he gets, though he has moved the picture meanwhile', () => {
  for (const [sig, a, b] of [['oo', 'a', 'b'], ['ooo', 'A', 'c'], ['o33', '0', 'A'], ['3333', '0', '1']]) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m), was = JSON.stringify(m.st), next = { ...m }, press = (x) => { const tok = endTokens(x); doCut(x, tok.end(a), tok.end(b)); };
    press(next);
    const ready = cutBody(bodyAfter(B, m, next), next), at = Float64Array.from(inHexagons(ready, next));
    assert.equal(JSON.stringify(m.st), was, `${sig}: the model he is looking at has been changed`);
    pan(m, [0, 0], [-0.7, 0.2]); settle(m); pan(m, [0, 0], [-0.6, 0.3]); settle(m);
    const before = { ...m };
    press(m);
    // the same pairs of pants; and each point of the body shows the place of them that it was made for, and that a body made at the press shows there
    const late = cutBody(bodyAfter(B, before, m), m), Q = inHexagons(ready, m), then = inHexagons(late, m), spot = (C, i) => { const { y, par } = C.tiles.list[C.tile[i]]; return [y, par, ...p3(C.X, i).map((x) => Math.round(1e7 * x))].join(); };
    assert.ok(!ready.afresh && fits(ready, m) && ready.sides.length === late.sides.length, sig);
    const there = new Map(Array.from({ length: late.n }, (_, i) => [spot(late, i), i]));
    let same = 0;
    for (let i = 0; i < ready.n; i++) {
      assert.ok(dist(p3(Q, i), p3(at, i)) < 1e-5, `${sig}: point ${i} is ${dist(p3(Q, i), p3(at, i))} from where it was made`);
      const o = there.get(spot(ready, i));
      if (o !== undefined && dist(p3(Q, i), p3(then, o)) < 1e-5) same++;
    }
    // (counted from another pair of pants a point here and there is drawn onto a line along another edge)
    assert.ok(same > 0.99 * ready.n, `${sig}: ${same} of ${ready.n} points are as the press has them`);
  }
});

test('while a slider is in his hand the page puts its geometry off: the print goes with the slider all the same', () => {
  for (const [address, c, tw, len] of [['k=ooo', 5, 0.2, 2.9], [HIS, 3, -0.3, 5.5]]) {
    const { st: { cuts } } = decode(address), B = bodyFor(decode(address)), now = decode(address), later = decode(address);
    assert.ok(cuts[c]);
    for (const [m, defer] of [[now, false], [later, true]]) { setTw(m, c, tw, defer); setLen(m, c, len, defer); }
    const [a, b] = [now, later].map((m) => placesOf(B, m, { places: new Float64Array(3 * B.n) }));
    let off = 0;
    for (let i = 0; i < B.n; i++) off = Math.max(off, dist(apply(a.home, p3(a.places, i)), apply(b.home, p3(b.places, i))));
    assert.ok(off < 1e-6, `${address}: ${off} from where it is to be`);
  }
});

test('every end of the surface has its name, and stands by it; and no end is named that the page cannot cut about', () => {
  for (const sig of ['iiii', 'iif', 'oiii', '3333', 'o*', 'of', 'o**', 'oxx', 'fff', '222f']) {
    const m = makeModel(parseSignature(sig)), C = cutBody(bodyFor(m), m), names = namesOn(C), ends = endsOf(m);
    assert.deepEqual(names.map((x) => x.key).sort(), [...ends.keys()].sort(), sig);
    // a tap there says the same: cusps, too, that stand on one pair of pants
    for (const { key, point } of names) {
      const at = C.tri.indexOf(point), e = endAt(C, (at - (at % 3)) / 3, [0, 1, 2].map((k) => (k === at % 3 ? 1 : 0)));
      assert.equal(e.key, key, `${sig}: a tap at the name of ${key}`);
      assert.ok(e.off < 0.05, `${sig}: ${key} is ${e.off} from its name`);
    }
  }
});

test('a tap says the nearest end of the piece under it: never a curve that is not shown', () => {
  for (const sig of ['oo', 'ooo', '3333', 'o33', 'o2i']) {
    const m = makeModel(parseSignature(sig)), ends = [...endsOf(m).values()], before = { ...m }, B = bodyFor(m);
    let C = cutBody(B, m);
    for (let round = 0; round < 2; round++) {
      const said = new Set();
      for (let j = 5; j < C.triTile.length; j += 131) {
        const e = endAt(C, j, [0.3, 0.3, 0.4]);
        said.add(e.key);
        assert.ok(e.f !== undefined || m.st.cuts[e.c].vis, `${sig}: ${e.key} is not shown`);
        assert.ok(C.open.pieces[C.open.pieceOf[C.tiles.list[C.triTile[j]].y]].pants.includes(e.y), `${sig}: ${e.key} is of another piece`);
      }
      assert.ok(said.size >= ends.length, `${sig}: only ${[...said]}`);
      if (round) break;
      const [a, b] = ends.flatMap((x, k) => ends.slice(k + 1).map((y) => [x, y])).find(([x, y]) => preview(m, x, y).ok);
      doCut(m, a, b);
      C = cutBody(bodyAfter(B, before, m), m);
    }
  }
});

test('the loop about two ends is there for a handle beside a cusp or a funnel too', () => {
  for (const sig of ['o3i', 'oii', 'oif', 'oi*', 'ooi']) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m), ends = [...endsOf(m).values()];
    let many = 0;
    ends.forEach((a, i) => ends.slice(i + 1).forEach((b) => { if (!preview(m, a, b).ok) return; many++; assert.ok(loopOn(B, m, [a, b]), `${sig}: no loop about ${keyOf(a)} and ${keyOf(b)}`); }));
    assert.ok(many > 5, sig);
  }
});

test('a cut on a surface with cusps leaves the mesh as fine as it was', () => {
  for (const [sig, a, b] of [['iiii', '0', '1'], ['iiii', '0', '2'], ['iiii', '1', '2'], ['oiii', '0', '1']]) {
    const m = makeModel(parseSignature(sig)), B = bodyFor(m), before = { ...m }, tok = endTokens(m);
    doCut(m, tok.end(a), tok.end(b));
    const A = bodyAfter(B, before, m);
    assert.ok(A && A.n < 1.6 * B.n, `${sig}, cut about ${a} and ${b}: ${A && A.n} points of ${B.n}`);
  }
});
