// Where the names of the cut body's ends stand (body-cut.js, namesOn): each can be read, none on another, a cone point's at that point after every cut, and none hops to and fro while he turns the body.
// (What a reader of the first body-cut.js saw, Thu 24 Dec 2026: each of these failed then.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, doCut, encode, makeModel, preview, setLen, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { keyOf } from '../src/tree.js';
import { bodyAfter, bodyFor } from '../src/body-map.js';
import { cutBody, hitOn, namesOn, standAt } from '../src/body-cut.js';

const HIS = 'k=oo&p=Abc.acB&c=2_0_1_o0/2_-0.11_2_o1/4.78619_0_3';
const p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The surface cut once in every way that the page has for it as it opens: [{ m, C, long }], the bodies opened. first: only the first so many. */
function eachCut(sig, long = null) {
  const start = makeModel(parseSignature(sig)), B = bodyFor(start), ends = new Map(start.st.pants.flat().filter((e) => e.k === undefined && !e.twin && (e.f !== undefined || start.st.cuts[e.c].o !== undefined)).map((e) => [keyOf(e) + (e.s ?? ''), e.f !== undefined ? { f: e.f } : { c: e.c, s: e.s }])), list = [...ends.values()], out = [];
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    const m = makeModel(parseSignature(sig)), before = { ...m }, v = preview(m, a, b);
    if (!v.ok || (long && !(Math.abs(v.len - long) < 0.01))) return;
    doCut(m, a, b);
    out.push({ m, long: v.len, C: cutBody(bodyAfter(B, before, m), m) });
  }));
  return { C: cutBody(B, start), cuts: out };
}

test('the two names of a cut stand apart, and before the body, not behind it', () => {
  for (const [sig, long] of [['o33', 5.26], ['2345', 3.8], ['3333', 3.85], ['o2222', 4.54], ['oo', 6.42]]) {
    const { m, C } = eachCut(sig, long).cuts[0], { eye, up, size } = C.base, right = cross(up, eye), pos = standAt(C, C.open, 1, new Float64Array(3 * C.n)), names = namesOn(C).map((x) => ({ ...x, at: p3(pos, x.point).map((v, k) => v + 0.09 * size * x.out[k]) }));
    assert.ok(names.length >= Object.keys(m.st.pants).length, sig);
    names.forEach((x, k) => {
      const hit = hitOn(C, pos, x.at.map((v, q) => v + 20 * size * eye[q]), eye.map((v) => -v));
      assert.ok(!hit || hit.t > 20 * size, `${sig}, ${long} long: the name of ${x.key} is behind the body`);
      for (const y of names.slice(k + 1)) { const d = x.at.map((v, q) => (v - y.at[q]) / size); assert.ok(Math.hypot(dot(d, right), dot(d, up)) > 0.12, `${sig}, ${long} long: ${x.key} and ${y.key} stand on each other`); }
    });
  }
});

test("a cone point's name is at that point, whatever he has cut", () => {
  // (two of order 2 are a segment, and lie on the cut round them, a Twist farther along)
  for (const sig of ['22222', '2223', '222f']) {
    const { C, cuts } = eachCut(sig), at = new Map(namesOn(C).filter((x) => x.f !== undefined).map((x) => [x.key, x.x]));
    assert.ok(cuts.length >= 3);
    for (const { C: A, long } of cuts) {
      const names = namesOn(A).filter((x) => x.f !== undefined);
      assert.equal(names.length, at.size, `${sig}, ${long} long`);
      for (const x of names) assert.ok(off(x.x, at.get(x.key)) < 0.02 * A.base.size, `${sig}, ${long} long: ${x.key} is named ${off(x.x, at.get(x.key))} away`);
    }
  }
});

test('while he turns the body a name keeps its place until another is better by far', () => {
  const m = decode(HIS), C = cutBody(bodyFor(m), m), { eye, up, size } = C.base, turned = (t) => { const x = cross(up, eye); return eye.map((v, k) => v * Math.cos(t) + x[k] * Math.sin(t)); };
  let was;
  const hops = new Map();
  for (let i = -80; i <= 80; i++) {
    const now = namesOn(C, { eye: turned((i * Math.PI) / 720), up, was });
    if (was) now.forEach((x, k) => { assert.equal(x.key, was[k].key); if (off(x.x, was[k].x) > 0.3 * size) hops.set(x.key + x.s, (hops.get(x.key + x.s) || 0) + 1); });
    was = now;
  }
  assert.ok([...hops.values()].every((n) => n <= 1), JSON.stringify([...hops]));
});

test('an address brings a cut back where he left it, with every name at its own point, however far he has slid it', () => {
  // (until Thu 24 Dec 2026, 15:00, the body was told by whichever naming of its points came nearest to the Lengths and Twists: from about twice its Length a cut round two points of 22222 came back round two others)
  for (const [sig, ...pair] of [['22222', { f: 0 }, { f: 1 }], ['22222', { f: 0 }, { f: 2 }], ['2223', { f: 1 }, { f: 2 }], ['oo']]) {
    const start = makeModel(parseSignature(sig)), B = bodyFor(start), m = makeModel(parseSignature(sig)), before = { ...m }, holes = start.st.pants.flat().filter((e) => e.c !== undefined && start.st.cuts[e.c].o !== undefined);
    const [a, b] = pair.length ? pair : holes.flatMap((x, i) => holes.slice(i + 1).filter((y) => y.c !== x.c).map((y) => [x, y])).find(([x, y]) => preview(m, x, y).ok), says = `${sig} about ${JSON.stringify([a, b])}`;
    assert.ok(preview(m, a, b).ok, says);
    const { id } = doCut(m, a, b), body = bodyAfter(B, before, m), L = m.st.cuts[id].len, t = m.st.cuts[id].tw;
    for (const [by, turn] of [[1, 0], [1.9, 0.2], [2.2, -0.2], [0.6, 0.15]]) {
      setLen(m, id, L * by); setTw(m, id, t + turn);
      const again = decode(encode(m)), C = cutBody(body, m), D = cutBody(bodyFor(again), again), { size } = C.base;
      const at = new Map(namesOn(C).filter((x) => x.f !== undefined).map((x) => [x.key, x.x]));
      for (const x of namesOn(D)) if (at.has(x.key)) assert.ok(off(x.x, at.get(x.key)) < 0.02 * size, `${says}, ${by} times as long: ${x.key} stands ${(off(x.x, at.get(x.key)) / size).toFixed(2)} away`);
      const rims = (X) => X.sides.flatMap((q) => q.rim.map((i) => p3(X.X, i))), now = rims(D);
      for (const q of C.sides.filter((x) => String(x.c) === String(id)).flatMap((x) => x.rim).filter((_, i) => i % 7 === 0).map((i) => p3(C.X, i))) assert.ok(Math.min(...now.map((r) => off(q, r))) < 0.05 * size, `${says}, ${by} times as long: the cut runs elsewhere`);
    }
  }
});
