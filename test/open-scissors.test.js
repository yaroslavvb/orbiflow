// With the scissors on Unfold opens the shape that they cut (src/body-open.js): by the sheet that the surface has where he found it, whatever he has cut it by and wherever he has slid a cut to.
// His ask of Wed 23 Dec 2026, 22:45: "make cuts consistent with the default shape", and that of 23:05: "have pretty unfoldings for everything in the catalog".
// (On Thu 24 Dec xxx, which opens with the scissors on, opened as one leaf that crumpled where the figure it has without them falls open in six petals; and 32 of the 82 surfaces that have a cut to make
// opened in another way after one cut, one longer Length or one Twist, a third of them in a hundred parts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLen, setTw } from './_skin-helpers.js';
import { bodyFor, foundFor, foundOn, placesOf } from '../src/body-map.js';
import { createBodyFigure, printedNow } from '../src/body-figure.js';
import { dist, triArea, unitPt } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { decode, doCut, endTokens, makeModel, parseSignature, sigOf } from '../src/model.js';
import { openParts, paperOf } from '../src/open-shape.js';
import { makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { giveFigure } from '../src/printed-shapes.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { areaOfState } from '../src/tree.js';

const model = (name) => (name.includes('=') ? decode(name) : makeModel(parseSignature(name))), at = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
const first = (m) => Object.keys(m.st.cuts).find((c) => m.st.cuts[c].vis), long = (by) => (m) => setLen(m, first(m), by * m.st.cuts[first(m)].len), turned = (by) => (m) => setTw(m, first(m), (m.st.cuts[first(m)].tw || 0) + by);
const cut = (ends) => (m) => { const tok = endTokens(m); doCut(m, tok.end(ends[0]), tok.end(ends[1])); }, both = (...all) => (m) => all.forEach((f) => f(m));
/** The model after the changes, each told to its closed shape, as the page tells them. */
function cutBy(name, changes) {
  const m = model(name), figure = createBodyFigure(m);
  for (const change of changes) { const before = { ...m }; change(m); assert.ok(figure.fits(m) || figure.after(before, m), `${name}: the closed shape goes with it`); figure.record(m); }
  giveFigure(m, figure); figure.record(m);
  return { m, figure };
}
const found = new Map(), foundOf = (name) => { if (!found.has(name)) found.set(name, whole(openParts(paperOf(printedUnfold(makeModel(sigOf(model(name)))))))); return found.get(name); };

/** The areas of the triangles that lie with their front up in the pattern, and of the others. */
function areasOf(places, tri) {
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) { const a = triArea(at(places, tri[t]), at(places, tri[t + 1]), at(places, tri[t + 2])); if (a > 0) up += a; else down -= a; }
  return [up, down];
}

const KLEIN = `k=ooo&p=adC.beA.cfB.def&c=${['1_o0', '2_o1', '3_o2', '4', '5', '6'].map((c) => '3.93594624883_0.375_' + c).join('/')}`;
const STATES = [
  ['xxx', [], [long(1.5)]], ['ox', [turned(0.3)]], ['oof', [cut('ab')]], ['o82', [cut('0a')]], ['225ix', [cut('0a')]], ['ooo', [cut('ac')]], ['oo33', [cut('ab'), long(1.4), cut('01')]], [KLEIN, []],
];

test('cut, slid or both, a surface opens in the petals and with the sides of the figure he found, and all of it', () => {
  for (const [name, ...states] of STATES) states.forEach((changes, k) => {
    const { m, figure } = cutBy(name, changes), was = foundOf(name), shape = whole(figure.whole(m)), now = whole(openParts(paperOf(shape))), { places, tri } = shape.mesh.at(1), why = `${name}, state ${k}`;
    assert.ok(was.petals > 2, `${why}: the figure he found falls open in petals`);
    assert.deepEqual([now.petals, now.border.length], [was.petals, was.border.length], `${why}: petals, and the sides of the tile`);
    // (what runs on without end has no such area, how much of a funnel is drawn is the picture's own affair)
    if (Object.values(m.st.cuts).some((c) => c.open)) return;
    // (and the tip of a cusp is cut off: as much of it as on the figure he found, whose sheets all end a horn there, those of 225i and of 225i× alike)
    const [up, down] = areasOf(places, tri), all = m.st.orders.includes(Infinity) ? Math.max(...areasOf(was.places, was.tri)) : areaOfState(m.st);
    assert.ok(all > 0.99 * areaOfState(m.st) && Math.abs(Math.max(up, down) / all - 1) < 1e-3 && Math.min(up, down) < 1e-4, `${why}: its area, ${Math.max(up, down) / all} of what it is to be, ${Math.min(up, down)} of it turned over`);
  });
});

test('as he found it, it opens with the scissors on as with them off, point for point', () => {
  for (const name of ['xxx', 'oo', '2222x', '33x']) {
    const { m, figure } = cutBy(name, []), now = whole(openParts(paperOf(whole(figure.whole(m))))), was = foundOf(name), a = now.unbend.at(0.5, new Float32Array(3 * now.n), 1), b = was.unbend.at(0.5, new Float32Array(3 * was.n), 1);
    assert.equal(now.n, was.n, name);
    let off = 0;
    for (let i = 0; i < 3 * now.n; i++) off = Math.max(off, Math.abs(a[i] - b[i]));
    assert.ok(off < 1e-4, `${name}: half way its points are ${off} from where they are with no scissors`);
  }
});

test('where a cut is slid far the open sheet has its print in place, to a hair, on the sides of its triangles too', () => {
  for (const [name, change] of [['oo', long(3)], ['oo', both(long(2), turned(0.5))], ['ooo', both(long(3), turned(0.25))]]) {
    const m = model(name), body = bodyFor(m);
    change(m);
    // how far the middle of each side, drawn flat, is from the place that the map gives the same spot
    const most = ({ X, N, tri, ends }, P, Q) => {
      const sides = [], mids = [];
      for (let j = 0; j < tri.length; j++) { const a = tri[j], b = tri[j % 3 === 2 ? j - 2 : j + 1]; if (a < b) { sides.push([a, b]); mids.push(...unitPt([0, 1, 2].map((k) => P[3 * a + k] + P[3 * b + k]))); } }
      const spots = whole(foundOn({ ...body, base: { ...body.base, own: { X, N, P: Float64Array.from(mids), tri, twin: null, ends } } })), { places } = placesOf(spots, m, { places: new Float64Array(mids.length), whole: true });
      return Math.max(...sides.map(([a, b], i) => dist(unitPt([0, 1, 2].map((k) => Q[3 * a + k] + Q[3 * b + k])), at(places, i))));
    };
    const plain = whole(foundOn(body)), fine = whole(foundFor(body, m)), P = new Float64Array(3 * fine.n);
    P.set(plain.P);
    for (let i = plain.n, k = 0; i < fine.n; i++, k += 2) P.set(unitPt([0, 1, 2].map((q) => P[3 * fine.ends[k] + q] + P[3 * fine.ends[k + 1] + q])), 3 * i);
    const before = most(plain, plain.P, placesOf(plain, m, { places: new Float64Array(3 * plain.n), whole: true }).places), now = most(fine, P, fine.places);
    assert.ok(before > 0.05 && now < 0.021, `${name}: the print is ${before} off as the sheet comes, and ${now} once its sides are halved there`);
    assert.ok(fine.n < 1.2 * plain.n, `${name}: ${plain.n} points, and ${fine.n}`);
  }
});

test('the figure in front goes with the opening: its frame is known again, for either disc', () => {
  const { m } = cutBy('xxx', [turned(0.3)]);
  for (const pole of [1, 0]) {
    whole(makeOpen(m, pole));
    const shape = openShape(m, printedNow(m), true, pole);
    assert.ok(openOf(m, pole) && shape && shape.view.every(Number.isFinite), `disc ${pole}`);
  }
});

test('a surface that has nothing to cut has no figure of the scissors\' own, and to ask for one is no fault', () => {
  // (on Thu 24 Dec an address with the scissors on opened *642 for each of these: the page takes that up where a surface cannot be made)
  for (const name of ['237', '642', '23i', 'iii', '22f']) assert.equal(createBodyFigure(model(name)), null, name);
  for (const name of ['23x', '222f', '2223']) assert.ok(createBodyFigure(model(name)), name);
});
