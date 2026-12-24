// The closed body of a surface, whatever its model is cut by: its points' places, its cuts, its pieces, the loop about two ends (body-map.js, body-cut.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, inv, mdot, triArea } from '../src/hyp.js';
import { decode, doCut, endTokens, makeModel, preview, setLen, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { areaOfState } from '../src/tree.js';
import { likeCut } from '../src/body-chain.js';
import { closedBody } from '../src/body-mesh.js';
import { bodyAfter, bodyFor, createTiles, fits, isJoint, placesOf } from '../src/body-map.js';
import { cutBody, endAt, hitOn, loopOn, namesOn, numbersOn, shownCuts, spreadOf, standAt } from '../src/body-cut.js';

const SYSTOLE = '3.93594624883_0.375';
const HIS = 'k=oo&p=Abc.acB&c=2_0_1_o0/2_-0.11_2_o1/4.78619_0_3';
const BOLZA = 'k=oo&p=aAc.cbB&c=3.057141838962_0_1_o0/3.057141838962_0_2_o1/4.896904895356_0_0';
const KLEIN = `k=ooo&p=adC.beA.cfB.def&c=${SYSTOLE}_1_o0/${SYSTOLE}_2_o1/${SYSTOLE}_3_o2/${SYSTOLE}_4/${SYSTOLE}_5/${SYSTOLE}_6`;
const ONE = 'k=ooo&p=cCd.Abe.aef.dfB&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/7.1315_0_4/6.04712_0_0';

const kept = new Map();
/** { m, B }: the model of an address and its body, made once. */
const at = (address) => { if (!kept.has(address)) kept.set(address, (() => { const m = decode(address); return { m, B: bodyFor(m) }; })()); return kept.get(address); };
const p3 = (A, i) => A.subarray(3 * i, 3 * i + 3);
const places = (B, m, whole = false) => placesOf(B, m, { places: new Float64Array(3 * B.n), whole }).places;

/** The areas of the triangles as they lie in the pattern: their sum, and how many are turned over. */
function areas(B, P) {
  let sum = 0, turned = 0, worst = 0;
  for (let j = 0; j < B.tri.length; j += 3) { const a = triArea(p3(P, B.tri[j]), p3(P, B.tri[j + 1]), p3(P, B.tri[j + 2])); sum += a; if (!(a > -1e-13)) { turned++; worst = Math.min(worst, a); } }
  return { sum, turned, worst };
}

/** How far the copies of each point of the body are from being one place of the pattern: every motion of the pattern is tried that could carry one to another. */
function apart(B, m, P) {
  const tiles = createTiles(m.geo, B.tiles.list[0].y, B.tiles.list[0].par, B.tiles.list[0].M);
  let worst = 0, copies = 0, t = 0;
  for (let i = 0; i < B.n; i++) {
    const r = B.twin[i];
    if (r === i) continue;
    copies++;
    const a = tiles.find(p3(P, r), t), { y, par, M } = tiles.list[a], q = apply(inv(M), p3(P, i === r ? i : r)), b = t = tiles.find(p3(P, i), t);
    let near = Infinity;
    const seen = new Set([b]), todo = [b];
    for (let k = 0; k < todo.length && k < 40 && near > 1e-7; k++) {
      const x = tiles.list[todo[k]];
      if (x.y === y && x.par === par) near = Math.min(near, dist(apply(x.M, q), p3(P, i)));
      for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
    }
    worst = Math.max(worst, near);
  }
  return { worst, copies };
}

test('the pattern a surface opens with, cut as the model is: its own cuts cost nothing, and his keep their names', () => {
  for (const sig of ['oo', 'ooo', 'oooo', 'o2', 'o33']) { const home = makeModel(parseSignature(sig)), r = likeCut(home, home); assert.ok(r && r.cost < 1e-9, sig); for (const [k, v] of r.ends) assert.equal(k, v); }
  const m = decode(HIS), r = likeCut(closedBody(m).home, m);
  assert.ok(Math.abs(r.st.cuts[3].len - 4.7862) < 1e-3 && Math.abs(r.st.cuts[2].tw) < 1e-9 && r.cost < 0.05);
  for (const [k, v] of r.ends) assert.equal(k, v);
});

test('the places are those of the pattern: one place for every point of the body, all areas whole, no triangle turned over', () => {
  for (const address of ['k=oo', HIS, BOLZA, 'k=ooo', ONE, KLEIN]) {
    const { m, B } = at(address), P = places(B, m), { sum, turned, worst } = areas(B, P), { worst: off, copies } = apart(B, m, P);
    assert.equal(turned, 0, `${address}: ${turned} triangles are turned over, the worst by ${worst}`);
    assert.ok(Math.abs(sum - areaOfState(m.st)) < 1e-6, `${address}: the area is ${sum}`);
    assert.ok(copies > 100 && off < 1e-6, `${address}: the copies of a point are ${off} apart`);
  }
});

test('the reference itself is not moved, and plain oo and ooo are their own reference', () => {
  for (const address of ['k=oo', HIS, 'k=ooo', KLEIN]) {
    const { B } = at(address), P = places(B, B.ref, true);
    let off = 0;
    for (let i = 0; i < B.n; i++) off = Math.max(off, dist(p3(P, i), p3(B.P, i)));
    assert.ok(off < 1e-7, `${address}: moved by ${off}`);
  }
  for (const address of ['k=oo', 'k=ooo']) {
    const { m, B } = at(address);
    for (const [c, x] of Object.entries(m.st.cuts)) assert.ok(Math.abs(x.len - B.ref.st.cuts[c].len) < 1e-9 && Math.abs(x.tw - B.ref.st.cuts[c].tw) < 1e-9);
  }
});

test('the cuts: closed lines of the mesh, each on its own axis, with as many pieces as he sees', () => {
  for (const [address, cuts, pieces] of [['k=oo', 2, 1], [HIS, 3, 2], [KLEIN, 6, 4], ['k=ooo', 3, 1], [ONE, 4, 2]]) {
    const { m, B } = at(address), C = cutBody(B, m), P = places(C, m, true), edges = new Set();
    assert.equal(shownCuts(m.st).length, cuts, address);
    assert.equal(C.open.pieces.length, pieces, address);
    for (let j = 0; j < C.tri.length; j++) { const a = C.twin[C.tri[j]], b = C.twin[C.tri[j % 3 === 2 ? j - 2 : j + 1]]; edges.add(a < b ? a + ',' + b : b + ',' + a); }
    for (const side of C.sides) {
      const { rim } = side, { M } = C.tiles.list[0], H = m.geo.hex[side.y];
      assert.ok(rim.length > 24 && new Set(rim.map((i) => C.twin[i])).size === rim.length, address);
      assert.deepEqual(rim.map((i) => C.twin[i]), C.sides[side.other].rim.map((i) => C.twin[i]));
      // it is closed, point by point an edge of the mesh
      rim.forEach((i, k) => { const a = C.twin[i], b = C.twin[rim[(k + 1) % rim.length]]; assert.ok(edges.has(a < b ? a + ',' + b : b + ',' + a), `${address}: the rim of cut ${side.c} is broken`); });
      // each of its points lies on the axis of the cut, where the model's own pattern has it, and once round it is as long as the cut
      const tiles = createTiles(m.geo, C.tiles.list[0].y, C.tiles.list[0].par, M), K = inv(H.end[side.i].K), len = m.st.cuts[side.c].len, along = [];
      let t = 0, off = 0;
      for (const i of rim) {
        const p = p3(P, i), around = [t = tiles.find(p, t)];
        for (let k = 0; k < 8; k++) if (around[k] !== undefined) for (const { id } of tiles.next(around[k])) if (!around.includes(id)) around.push(id);
        let least = Infinity, s = 0;
        for (const id of around) { const x = tiles.list[id]; if (x.y !== side.y) continue; const q = apply(inv(x.M), p), h = Math.abs(Math.asinh(mdot(q, H.end[side.i].n))), z = apply(K, q), u = Math.atanh(z[0] / z[2]) * (x.par ? -1 : 1); if (h < least - 1e-9 && Math.abs(u) < 0.51 * len) { least = h; s = u; } }
        off = Math.max(off, least); along.push(s);
      }
      assert.ok(off < 1e-6, `${address}: cut ${side.c} is ${off} from its axis`);
      const steps = along.map((s, k) => { const d = along[(k + 1) % along.length] - s; return d - len * Math.round(d / len); }), sum = Math.abs(steps.reduce((a, b) => a + b, 0));
      assert.ok(Math.abs(sum - len) < 1e-6 && steps.every((d) => Math.sign(d) === Math.sign(steps[0])), `${address}: once round cut ${side.c} is ${sum} and not ${len}`);
    }
  }
});

test('a slider of Length or Twist moves the print by small steps, and turns no triangle over', () => {
  for (const [address, only] of [['k=oo'], [HIS], ['k=ooo', [1, 4]], [ONE, [4, 6]]]) {
    const { B } = at(address), m = decode(address);
    for (const c of only || Object.keys(m.st.cuts)) {
      if (!isJoint(m.st.cuts[c])) continue;
      const { len, tw } = m.st.cuts[c];
      for (const [set, values, back] of [[setLen, [0.7, 0.85, 1.2, 1.5].map((x) => x * len), len], [setTw, [-0.5, -0.25, 0.25, 0.5], tw]]) {
        let before = null;
        for (const v of values) {
          set(m, c, v);
          const P = places(B, m), { sum, turned, worst } = areas(B, P);
          assert.equal(turned, 0, `${address}, cut ${c} at ${v}: ${turned} turned over, the worst by ${worst}`);
          assert.ok(Math.abs(sum - areaOfState(m.st)) < 1e-6);
          // a hundredth of the slider's way on, and no point has gone far
          set(m, c, v * (set === setLen ? 1.005 : 1) + (set === setTw ? 0.01 * (v > 0 ? -1 : 1) : 0));
          before = places(B, m, true); set(m, c, v);
          const now = places(B, m, true);
          let far = 0;
          for (let i = 0; i < B.n; i++) far = Math.max(far, dist(p3(before, i), p3(now, i)));
          // (all is told from the middle of the sheet: a piece beyond the cut goes with it, the farther the more)
          assert.ok(far < 0.25, `${address}, cut ${c} at ${v}: a point moved by ${far}`);
        }
        set(m, c, back);
      }
    }
  }
});

test('after a cut of his own every point keeps the place it has: nothing moves', () => {
  const m = makeModel(parseSignature('oo')), tok = endTokens(m);
  setTw(m, 2, -0.11); setLen(m, 1, 2.6);
  const B = bodyFor(m), was = placesOf(B, m, { places: new Float64Array(3 * B.n), whole: true }), before = { ...m }, view = m.st.view.slice();
  doCut(m, tok.end('A'), tok.end('b'));
  assert.ok(!fits(B, m));
  const A = bodyAfter(B, before, m), now = placesOf(A, m, { places: new Float64Array(3 * A.n), whole: true }), go = inv(view), to = inv(m.st.view);
  assert.ok(fits(A, m));
  // (both told in the picture, which the page's Cut leaves alone; a point may have another of its copies: so by the tiles of the pattern after the cut)
  const tiles = createTiles(m.geo, m.st.root, 0, m.geo.M[m.st.root]);
  let worst = 0;
  for (let i = 0; i < A.base.n; i += 5) {
    assert.ok(Math.hypot(...[0, 1, 2].map((k) => A.X[3 * i + k] - B.X[3 * i + k])) < 0.05);
    // (a point may have been drawn onto a cut: only those that have not)
    if ([0, 1, 2].some((k) => Math.abs(A.X[3 * i + k] - A.base.X[3 * i + k]) > 1e-12 || Math.abs(B.X[3 * i + k] - B.base.X[3 * i + k]) > 1e-12)) continue;
    const p = apply(inv(go), apply(was.home, p3(was.places, i))), q = apply(inv(to), apply(now.home, p3(now.places, i))), a = tiles.find(p), b = tiles.find(q), x = tiles.list[a], z = tiles.list[b];
    if (x.y !== z.y || x.par !== z.par) continue;
    worst = Math.max(worst, dist(apply(inv(x.M), p), apply(inv(z.M), q)));
  }
  assert.ok(worst < 1e-6, `moved by ${worst}`);
  assert.equal(areas(A, places(A, m)).turned, 0);
});

test('the pieces stand apart by an even gap, and closed they are the body', () => {
  for (const [address, cuts] of [[HIS, [1, 2, 3]], ['k=oo', [1, 2]], [KLEIN, [1, 2, 3, 4, 5, 6]]]) {
    const { m, B } = at(address), C = cutBody(B, m), shut = standAt(C, C.open, 0, new Float64Array(3 * C.n)), open = standAt(C, C.open, 1, new Float64Array(3 * C.n));
    assert.ok(shut.every((x, i) => x === C.X[i]));
    for (const { c, normal } of C.open.planes) {
      const [a, b] = C.sides.filter((x) => x.c === c), gaps = a.rim.map((i, k) => [0, 1, 2].reduce((s, q) => s + (open[3 * b.rim[k] + q] - open[3 * i + q]) * normal[q], 0));
      assert.ok(gaps.every((g) => Math.abs(g - C.open.gaps[c]) < 2e-3), `${address}: cut ${c} opens unevenly`);
      assert.ok(C.open.gaps[c] > 0.07 && C.open.gaps[c] < 0.16, `${address}: cut ${c} opens by ${C.open.gaps[c]}`);
    }
    // the two sides of every other edge stay together
    const spots = new Map();
    for (let j = 0; j < C.tri.length; j++) { const i = C.tri[j], key = C.twin[i] + ':' + C.open.pieceOf[C.tiles.list[C.tile[i]].y]; if (!spots.has(key)) spots.set(key, new Set()); spots.get(key).add([0, 1, 2].map((k) => (C.open.D[3 * i + k] * 1e6).toFixed(0)).join()); }
    const rims = new Set(C.sides.flatMap((s) => s.rim.map((i) => C.twin[i])));
    for (const [key, set] of spots) if (!rims.has(Number(key.split(':')[0]))) assert.equal(set.size, 1, address);
    // with the last cut shut again it stands as it would without it
    const fewer = spreadOf(C, { cuts: cuts.slice(0, -1) });
    for (const s of C.sides.filter((x) => x.c === cuts.at(-1) && x.s === 0)) s.rim.forEach((i, k) => { const o = C.sides[s.other].rim[k]; for (let q = 0; q < 3; q++) assert.ok(Math.abs(fewer.D[3 * i + q] - fewer.D[3 * o + q]) < 1e-9); });
  }
});

test('the loop about two ends is the curve his Cut cuts along', () => {
  for (const [address, a, b] of [['k=oo', 'A', 'b'], ['k=oo', 'a', 'b'], ['k=ooo', 'A', 'b'], ['k=ooo', 'a', 'C']]) {
    const { B } = at(address), m = decode(address), tok = endTokens(m), ends = [tok.end(a), tok.end(b)], L = loopOn(B, m, ends), want = preview(m, ...ends);
    assert.ok(L && want.ok && Math.abs(L.len - want.len) < 1e-9 && Math.abs(L.whole - L.len) < 1e-6, `${address} ${a}${b}: ${L && L.whole} of ${want.len}`);
    // closed: its points follow each other on the body, the last on to the first
    const n = L.tri.length;
    for (let k = 0; k < n; k++) assert.ok(Math.hypot(...[0, 1, 2].map((q) => L.x[3 * k + q] - L.x[3 * ((k + 1) % n) + q])) < 0.2, `${address} ${a}${b}: broken at ${k}`);
    // and the rim of the cut, once he has made it, is that curve
    const before = { ...m }, { id } = doCut(m, ...ends), C = cutBody(bodyAfter(B, before, m), m), rim = C.sides.find((s) => s.c === Number(id)).rim.map((i) => p3(C.X, i));
    let far = 0;
    for (let k = 0; k < n; k++) {
      let near = Infinity;
      rim.forEach((p, j) => { const q = rim[(j + 1) % rim.length], d = [0, 1, 2].map((i) => q[i] - p[i]), e = [0, 1, 2].map((i) => L.x[3 * k + i] - p[i]), t = Math.max(0, Math.min(1, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))); near = Math.min(near, Math.hypot(...[0, 1, 2].map((i) => e[i] - t * d[i]))); });
      far = Math.max(far, near);
    }
    assert.ok(far < 1e-3, `${address} ${a}${b}: the cut is ${far} from the loop`);
  }
});

test('names, numbers, and what is under a finger', () => {
  const { m, B } = at(HIS), C = cutBody(B, m), names = namesOn(C), numbers = numbersOn(C), { eye } = C.base;
  assert.deepEqual(names.map((x) => x.key + (x.key.length > 2 ? '' : x.s)).sort(), ['c1+', 'c1-', 'c2+', 'c2-', 'c30', 'c31']);
  assert.deepEqual(numbers.map((x) => x.c), [1, 2, 3]);
  for (const { points } of numbers) assert.equal(C.twin[points[0]], C.twin[points[1]]);
  // a ray from the eye through a number's place, a little to the side of the gap, meets the cuff of that cut
  const stand = standAt(C, C.open, 1, new Float64Array(3 * C.n));
  for (const side of C.sides) {
    const j = side.from + 3, x = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + stand[3 * C.tri[3 * j + q] + k] / 3, 0)), n = p3(C.N, C.tri[3 * j]), hit = hitOn(C, stand, x.map((v, k) => v + 0.05 * n[k]), Array.from(n, (v) => -v));
    assert.ok(hit && C.band[hit.tri] === C.sides.indexOf(side));
    const e = endAt(C, m, hit.tri, hit.at);
    assert.equal(e.key, side.key); assert.equal(e.s, side.s); assert.equal(e.piece, C.open.pieceOf[side.y]);
  }
  assert.ok(Math.abs(Math.hypot(...eye) - 1) < 1e-9);
});
