// What is seen on a closed body whose mirrors have corners (body-cut.js, body-figure.js): its names and signs, the arcs across a plate; and Unfold from it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dist } from '../src/hyp.js';
import { doCut, endTokens, makeModel } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { bodyFor, placesOf } from '../src/body-map.js';
import { arcsOn, cutBody, endAt, hitOn, namesOn, numbersOn } from '../src/body-cut.js';
import { sidesOver } from '../src/body-tiles.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { createPageGuests } from '../src/page-guests.js';

const of = (sig) => makeModel(parseSignature(sig)), p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
/** The points on the edge of a body, where it ends at a mirror. */
const edgeOf = ({ tri, n, twin }) => { const out = new Set(); sidesOver(tri, n, twin).forEach((o, j) => { if (o < 0) { out.add(twin[tri[j]]); out.add(twin[tri[j % 3 === 2 ? j - 2 : j + 1]]); } }); return out; };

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
