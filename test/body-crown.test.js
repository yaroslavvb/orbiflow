// The closed body where a mirror has corners (body-crown.js, body-map.js): every surface of that kind keeps its own shape under the scissors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dist, mdot } from '../src/hyp.js';
import { cutsOf, decode, doCut, doJoin, endTokens, makeModel, preview, setLen, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { areaOfState } from '../src/tree.js';
import { areaOf } from '../src/body-mesh.js';
import { bodyAfter, bodyFor, fits, inHexagons, isRound, placesOf } from '../src/body-map.js';
import { arcsOn, cutBody, endAt, hitOn, loopOn, namesOn, numbersOn } from '../src/body-cut.js';
import { sidesOver } from '../src/body-tiles.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { createPageGuests } from '../src/page-guests.js';

const of = (sig) => makeModel(parseSignature(sig)), p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
/** o∗642 as he had it open when he asked, and with its handle's and its neck's sliders moved. */
const HIS = 'k=o*642&p=aAb.zyc.cxd.bBd&c=2_0_1_o0/2.4_0_2_c0/2.4_0_0_a0/2.4_0.25_0_a0';
const SLID = 'k=o*642&p=aAb.zyc.cxd.bBd&c=2.6_-0.31_1_o0/3.1_0.4_2_c0/2.4_0_0_a0/2.4_0.25_0_a0';
/** So much area may be wanting where a horn runs out to infinity: the body ends in a blunt tip there. */
const short = (m) => 0.13 * [...m.st.corners, ...m.st.orders].filter((k) => k === Infinity).length + 1e-6;

/** The triangles as they lie in the pattern: the area of all, and which share of the print is turned over. */
function lying(B, m) {
  const Q = inHexagons(B, m), { tri, triTile, tiles: { list, hand } } = B;
  let sum = 0, over = 0, all = 0;
  triTile.forEach((t, j) => { const x = (list[t].par ? -hand : hand) * areaOf(Q, 3 * tri[3 * j], 3 * tri[3 * j + 1], 3 * tri[3 * j + 2]); sum += 2 * Math.atan(x / 2); all += Math.abs(x); if (x < -1e-13) over -= x; });
  return { sum, over: over / all };
}
/** Its edges: those that are met from both sides but not once from each are cracks (over a cross-cap the two sides run the same way); those met from one side alone are the edge of the surface. */
function edgesOf({ tri, twin, on, ref: { st } }) {
  const met = new Map(), cap = (i) => st.cuts[on[i]]?.cross !== undefined;
  for (let j = 0; j < tri.length; j++) { const a = twin[tri[j]], b = twin[tri[j % 3 === 2 ? j - 2 : j + 1]], key = a < b ? a * 4194304 + b : b * 4194304 + a; if (a === b || (cap(tri[j]) && cap(tri[j % 3 === 2 ? j - 2 : j + 1]))) continue; const l = met.get(key) ?? [0, 0]; l[0] += a < b ? 1 : -1; l[1]++; met.set(key, l); }
  const all = [...met.values()];
  return { cracks: all.filter(([s, n]) => s && n > 1).length, border: all.filter(([, n]) => n === 1).length };
}
/** The points on that edge. */
const edgeOf = ({ tri, n, twin }) => { const out = new Set(); sidesOver(tri, n, twin).forEach((o, j) => { if (o < 0) { out.add(twin[tri[j]]); out.add(twin[tri[j % 3 === 2 ? j - 2 : j + 1]]); } }); return out; };
/** How far that edge is from the mirror: from the seams of a pair of pants, from the middle line of the one at a crown's neck, or from the line of an arc about two corners of order 2, which are squeezed to it. */
function offMirror(B, m) {
  const Q = inHexagons(B, m), { tri, triTile, tiles: { list }, n, twin } = B, { st, geo } = m;
  let far = 0;
  sidesOver(tri, n, twin).forEach((other, j) => {
    if (other >= 0) return;
    const { y } = list[triTile[(j - (j % 3)) / 3]], H = geo.hex[y], ends = st.pants[y], q = p3(Q, tri[j]);
    // (a plain mirror is a cuff of its pants, and a horn's blunt tip is none)
    if (ends.some((e) => e.c !== undefined && st.cuts[e.c].mir !== undefined) || Math.acosh(q[2]) > 4) return;
    const lines = [...H.w, ...(ends.some((e) => e.twin) ? [[1, 0, 0]] : []), ...H.end.filter((e, i) => e.kind === 'cuff' && geo.sides[ends[i].c].some((x) => geo.hex[x.y].flat)).map((e) => e.n)];
    far = Math.max(far, Math.min(...lines.map((w) => Math.abs(mdot(w, q)))));
  });
  return far;
}
/** All that a body has to be, but for the share of the print that may be turned over. */
function whole(B, m, name, most = 1e-6) {
  const { sum, over } = lying(B, m), one = edgesOf(B), two = edgesOf(cutBody(B, m));
  assert.ok(over <= most, `${name}: ${over} of the print is turned over`);
  assert.ok(Math.abs(sum - areaOfState(m.st)) < short(m), `${name}: the area is ${sum} and not ${areaOfState(m.st)}`);
  assert.ok(one.cracks === 0 && two.cracks === 0 && one.border > 20, `${name}: ${one.cracks} cracks, ${two.cracks} once it is cut, an edge of ${one.border}`);
  // (told by their line: about a horn that runs out to infinity the places are told less exactly)
  assert.ok(offMirror(B, m) < (short(m) > 0.1 ? 0.05 : 1e-6), `${name}: its edge is ${offMirror(B, m)} off the mirror`);
}

test('a surface with corners in its mirrors has a body: areas whole, nothing turned over, no crack, its edge on the mirror', () => {
  // a handle or a neck; two mirrors; plates with arcs; one pair of pants
  for (const sig of ['o*642', 'oo*642', '333*i', '34*ix', '22*22', '*2223', '*22222', '*iiii', '2*32', '3*22', '*23*', '*22*', '*642', '3*4', 'i*i']) { const m = of(sig), B = bodyFor(m); assert.ok(B, sig); whole(B, m, sig); }
  // (thirteen cone points and more: the pattern is cut as the surface opens with it, and there is nothing to seek)
  const m = of('2222222222222'), B = bodyFor(m), { sum, over } = lying(B, m);
  assert.ok(over === 0 && Math.abs(sum - areaOfState(m.st)) < 1e-6 && edgesOf(B).border === 0);
  // (a sheet that comes back to itself turned about has none yet, and neither have those that are nothing but funnels)
  for (const sig of ['*23x', 'ff']) assert.equal(bodyFor(of(sig)), null, sig);
});

test('his own o∗642: its Lengths and Twists from end to end leave the edge on the mirror, and back again it is what it was', () => {
  const m = decode(HIS), B = bodyFor(m), first = placesOf(B, m, { uv: new Float32Array(2 * B.n) }).uv.slice();
  whole(B, m, 'his');
  assert.deepEqual(cutsOf(m).map((c) => Number(c.id)), [1, 2]);
  for (const c of [1, 2]) {
    const { len, tw } = m.st.cuts[c];
    for (const [set, values, back] of [[setLen, [0.6, 1.1, 3.5, 5], len], [setTw, [-0.5, -0.2, 0.3, 0.5], tw]]) { for (const v of values) { set(m, c, v); whole(B, m, `cut ${c} at ${v}`, 0.002); } set(m, c, back); }
  }
  const again = placesOf(B, m, { uv: new Float32Array(2 * B.n) }).uv;
  assert.ok(again.every((v, i) => Math.abs(v - first[i]) < 1e-6));
  const slid = decode(SLID);
  whole(bodyFor(slid), slid, 'slid');
});

test('cuts of his own beside such a mirror: the body is carried from each to the next, and the loop about two ends is the curve that he cuts', () => {
  // (333∗i lies on its pattern as its own image in a mirror; and the crown is an end like any other)
  for (const [sig, steps] of [['oo*642', ['Ab', 'bc', 'AB']], ['333*i', ['a0', '12']], ['o**234', ['Ab', 'bc']]]) {
    const m = of(sig);
    let B = bodyFor(m), last = null;
    steps.forEach((two, k) => {
      const name = `${sig}, ${steps.slice(0, k + 1).join(' ')}`;
      for (const [c, x] of Object.entries(m.st.cuts)) if (x.vis && isRound(x)) { setLen(m, c, x.len * (k % 2 ? 1.15 : 0.9)); setTw(m, c, k % 2 ? -0.2 : 0.15); }
      if (last) doJoin(m, last);
      const tok = endTokens(m), ends = [...two].map((x) => tok.end(x)), want = preview(m, ...ends), L = loopOn(B, m, ends), before = { ...m };
      assert.ok(L && Math.abs(L.len - want.len) < 1e-4 * want.len, `${name}: a loop ${L?.len} long and not ${want.len}`);
      last = doCut(m, ...ends).id;
      const A = bodyAfter(B, before, m);
      assert.ok(fits(A, m) && !A.afresh, `${name}: the body is not carried on`);
      whole(A, m, name, 0.001);
      // and the rim of the cut lies along that loop
      const rim = cutBody(A, m).sides.find((s) => s.c === Number(last) && s.rim.length).rim.map((i) => p3(A.X, i)), n = L.x.length / 3;
      let far = 0;
      for (let i = 0; i < n; i += 5) far = Math.max(far, Math.min(...rim.map((p, j) => { const q = rim[(j + 1) % rim.length], d = q.map((v, c) => v - p[c]), e = p3(L.x, i).map((v, c) => v - p[c]), t = Math.max(0, Math.min(1, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1))); return Math.hypot(...e.map((v, c) => v - t * d[c])); })));
      assert.ok(far < 4e-3 * A.base.size, `${name}: the cut is ${far} from the loop`);
      B = A;
    });
  }
});

test('a crown has its name at its mirror and its corners their signs; on a plate each corner has its own; and a tap there means them', () => {
  const said = (sig) => { const m = of(sig), C = cutBody(bodyFor(m), m); return { C, names: namesOn(C).filter((x) => x.key !== 'c' + x.c || x.s === undefined), numbers: numbersOn(C).map((x) => x.c) }; };
  // (the two rims of a cut have no name of their own: `s`, body-figure.js)
  const a = said('o*642');
  assert.deepEqual(a.names.map((x) => x.key).sort(), ['c1+', 'c1-', 'c2', 'c2:0', 'c2:1', 'c2:2']);
  assert.deepEqual(a.names.filter((x) => x.order).map((x) => x.order).sort(), [2, 4, 6]);
  assert.deepEqual(a.numbers, [1, 2]);
  // (at a corner at infinity the horn that runs out there says it)
  assert.deepEqual(said('333*i').names.map((x) => x.key).sort(), ['c1', 'f0', 'f1', 'f2']);
  assert.deepEqual(said('*2223').names.map((x) => x.key).sort(), ['k0', 'k1', 'k2', 'k3']);
  assert.deepEqual(said('*23*').names.map((x) => x.key).sort(), ['c1', 'k0', 'k1']);
  // (a plate with nothing to cut wears its print under the scissors too, for its corners; a ball with three cone points is the page's own figure as it is)
  assert.deepEqual(createBodyFigure(of('*642')).marks([0, 0, 1]).map((x) => x.key).sort(), ['k0', 'k1', 'k2']);
  assert.equal(createBodyFigure(of('237')), null);
  // (with its cuts open the neck of a crown has the crown's name and its own number, two marks for one end. The stage tells marks apart by their keys: the number was put where the name was)
  for (const sig of ['o*642', 'oo*642', 'o**234', '333*i', '3f*ix']) {
    const m = of(sig), F = createBodyFigure(m);
    F.cutAs(m); F.stand(1, 0);
    const marks = F.marks([0, 0, 1]), necks = Object.keys(m.st.cuts).filter((c) => m.st.cuts[c].crown !== undefined).map(Number);
    assert.equal(new Set(marks.map((x) => x.key)).size, marks.length, `${sig}: ${marks.map((x) => x.key)}`);
    for (const c of necks) assert.deepEqual(marks.filter((x) => x.c === c && !x.order).map((x) => !!x.number), [false, true], sig);
    // (and the stage shows a name while the place that it goes by is seen. The one of ∗234 on o∗∗234 went by the far rim of its crown, behind the near one, and was not shown)
    const { eye, size } = F.cut.base, pos = F.record(m).mesh.at(1).pos;
    for (const { x } of marks.filter((q) => necks.includes(q.c) && !q.number)) { const h = hitOn(F.cut, pos, x.map((v, k) => v + 20 * size * eye[k]), eye.map((v) => -v)), behind = h ? 20 - h.t / size : 0; assert.ok(behind < 0.05, `${sig}: the place of a name is ${behind.toFixed(2)} behind the front`); }
  }
  // (a cone point alone in a mirror with corners: its name is at its tip, and not on the mirror that it is seen in)
  for (const sig of ['3*4', '2*32', '3*22']) {
    const { C, names } = said(sig), { point } = names.find((x) => x.key === 'f0'), round = (i) => { let turn = 0; for (let j = 0; j < C.tri.length; j++) if (C.twin[C.tri[j]] === C.twin[i]) { const [a, b, c] = [0, 1, 2].map((k) => p3(C.X, C.tri[j - (j % 3) + ((j + k) % 3)])), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]); turn += Math.acos((u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (Math.hypot(...u) * Math.hypot(...w))); } return turn; };
    assert.ok(names.filter((x) => x.key === 'f0').length === 1 && !edgeOf(C).has(C.twin[point]) && round(point) < 5.5, sig);
  }
  // each stands by a point of the body that is of its own end: there a tap means it
  for (const [sig, keys] of [['o*642', ['c2']], ['*2223', ['k0', 'k3']], ['333*i', ['f0', 'c1']]]) {
    const { C, names } = said(sig);
    for (const key of keys) { const { point } = names.find((x) => x.key === key), j = C.tri.indexOf(point), at = [0, 0, 0]; at[j % 3] = 1; assert.equal(endAt(C, (j - (j % 3)) / 3, at).key, key, `${sig}: ${key}`); }
  }
});

test('an arc across a plate is a line of the shape from mirror to mirror, and nothing opens there', () => {
  for (const [sig, arcs] of [['*2223', [1]], ['*22222', [1, 2]], ['2*32', [1]], ['*iiii', [1]], ['*23*', [2]], ['o*642', []]]) {
    const m = of(sig), C = cutBody(bodyFor(m), m), lines = arcsOn(C), P = placesOf(C, m, { places: new Float64Array(3 * C.n), whole: true }).places;
    assert.deepEqual(lines.map((x) => x.c), arcs, sig);
    const edges = new Set(), border = edgeOf(C);
    for (let j = 0; j < C.tri.length; j++) { const a = C.twin[C.tri[j]], b = C.twin[C.tri[j % 3 === 2 ? j - 2 : j + 1]]; edges.add(a < b ? a + ',' + b : b + ',' + a); }
    for (const { c, line } of lines) {
      let long = 0;
      line.forEach((i, k) => { if (!k) return; const a = C.twin[line[k - 1]], b = C.twin[i]; assert.ok(edges.has(a < b ? a + ',' + b : b + ',' + a), `${sig}: arc ${c} is broken`); long += dist(p3(P, line[k - 1]), p3(P, i)); });
      // (about a cone point of order 2 it runs to that point, and back along itself)
      const back = sig === '2*32';
      assert.ok(border.has(C.twin[line[0]]) && border.has(C.twin[line.at(-1)]) === !back, `${sig}: arc ${c} ends inside the plate`);
      assert.ok(Math.abs(long - m.st.cuts[c].len / (back ? 4 : 2)) < 1e-6, `${sig}: arc ${c} is ${long} long`);
    }
  }
});

test('Unfold from the shape that is cut is the sheet that the surface opens with', () => {
  const flat = (m) => { const it = makeOpen(m); while (!it.next().done); return openOf(m); };
  for (const sig of ['oo*642', '333*i', '*23*']) {
    const m = of(sig), home = flat(of(sig));
    giveFigure(m, createBodyFigure(m));
    const it = flat(m);
    assert.ok(it && it.flat.uv.length === home.flat.uv.length && it.petals?.length === home.petals?.length, sig);
    assert.ok(it.flat.uv.every((v, i) => Math.abs(v - home.flat.uv[i]) < 1e-5), sig);
  }
});

test('Unfold has its key on a surface that he cut, also where the page has no print of its own for that cut', () => {
  for (const [sig, two] of [['oo*642', 'AB'], ['o**234', 'Ab'], ['333*i', 'a0']]) {
    const m = of(sig), page = { print: {}, view: { m } }, key = createPageGuests({ page, ask: {}, parts: { stage: { setTorusUnfold() {} } }, dom: { $: () => null } }).unfoldKey, home = key(), figure = createBodyFigure(m), before = { ...m }, tok = endTokens(m);
    giveFigure(m, figure);
    doCut(m, ...[...two].map((x) => tok.end(x)));
    assert.ok(figure.after(before, m)); giveFigure(m, figure);
    assert.ok(home && key() === home, `${sig}: ${key()} and not ${home}`);
  }
});
