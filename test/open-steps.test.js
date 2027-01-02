// How a surface's opening is made ahead (src/open-unfold.js, makeSome): in short steps, with all that its first picture needs; and what the steps go by: which triangles of a sheet
// meet (src/open-mates.js), what is glued to what (src/open-glue.js), and the way from the closed figure to the flat one (src/unbend.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { openParts, paperOf } from '../src/open-shape.js';
import { makeOpen, makeSome, openOf, openShape } from '../src/open-unfold.js';
import { skinParts, skinPrint } from '../src/skin-print.js';
import { ALONE, MANY, borderOf, matesOf, nextOf } from '../src/open-mates.js';
import { gluedOf } from '../src/open-glue.js';
import { unbendOf } from '../src/unbend.js';
import { whole } from '../src/in-steps.js';
import { openSheet } from './_open-hand-helpers.js';

const never = function* () {};
/** What the thread itself has worked by now, ms, where Node tells it: a machine with other work to do holds a piece up for as long as it likes. */
const worked = process.threadCpuUsage ? () => { const t = process.threadCpuUsage(); return (t.user + t.system) / 1000; } : () => performance.now();

test('beyond each side of a triangle is the one that has it too; where none does, or more than one, it says so', () => {
  // two triangles on the side 1-2, and three on the side 4-5
  const tri = [0, 1, 2, 2, 1, 3, 4, 5, 6, 5, 4, 7, 4, 5, 8], mates = whole(matesOf(tri, 9, never));
  assert.equal(mates[1], 3); assert.equal(mates[3], 1);
  assert.deepEqual([mates[0], mates[2], mates[4], mates[5]], [ALONE, ALONE, ALONE, ALONE]);
  assert.deepEqual([mates[6], mates[9], mates[12]], [MANY, MANY, MANY]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(nextOf), [1, 2, 0, 4, 5, 3]);
  // (what three have is no border)
  assert.deepEqual(borderOf(tri, 9).map(({ a, b }) => [a, b]), [[0, 1], [2, 0], [1, 3], [3, 2], [5, 6], [6, 4], [4, 7], [7, 5], [5, 8], [8, 4]]);
  assert.deepEqual(borderOf(tri, 9)[1], { a: 2, b: 0, f: 0, k: 2 });
});

test('along the border of a sheet that is bent round, its two ends are glued and its rims are not', () => {
  // a tube of eight flat strips, open where it began
  const N = 8, X = [], tri = [];
  for (let i = 0; i <= N; i++) for (const z of [0, 1]) X.push(Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N), z);
  for (let i = 0; i < N; i++) { const [a, b, c, d] = [2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 3]; tri.push(a, b, c, c, b, d); }
  const edges = borderOf(tri, X.length / 3), glued = whole(gluedOf(X, edges, 1e-6, [], null, null, never)), up = edges.filter((e) => X[3 * e.a + 2] !== X[3 * e.b + 2]);
  assert.equal(edges.length, 2 * N + 2);
  assert.equal(up.length, 2);
  assert.equal(glued.size, 2);
  // (told with its ends in the same order)
  for (const e of up) { const o = glued.get(e); for (const [i, j] of [[e.a, o.a], [e.b, o.b]]) { assert.notEqual(i, j); assert.ok(Math.hypot(...[0, 1, 2].map((k) => X[3 * i + k] - X[3 * j + k])) < 1e-9); } }
});

test('a sheet that is unrolled keeps its size on the way, and has turned half as far when half of it is made', () => {
  // three quarters of a tube of radius 1, in thin strips, unrolled onto the plane
  const N = 24, all = 1.5 * Math.PI, closed = [], open = [], tri = [];
  for (let i = 0; i <= N; i++) for (const z of [0, 0.5, 1]) { const a = (all * i) / N - all / 2; closed.push(Math.sin(a), z, 1 - Math.cos(a)); open.push(a, z, 0); }
  for (let i = 0; i < N; i++) for (const k of [0, 1]) { const a = 3 * i + k, b = a + 3; tri.push(a, b, a + 1, a + 1, b, b + 1); }
  const unbend = whole(unbendOf({ closed: Float64Array.from(closed), open: Float64Array.from(open), tri: Uint16Array.from(tri), root: 2 * N + 1 }, never)), at = new Float32Array(closed.length);
  assert.ok(Math.abs(unbend.most - all / 2) < 0.2, `it turns by ${unbend.most}`);
  for (const [s, form] of [[0, closed], [1, open]]) { unbend.at(s, at); at.forEach((v, i) => assert.ok(Math.abs(v - form[i]) < 1e-3, `${i} at ${s}`)); }
  unbend.at(0.5, at);
  const long = (P, i, j) => Math.hypot(...[0, 1, 2].map((k) => P[3 * i + k] - P[3 * j + k]));
  for (let t = 0; t < tri.length; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const l = long(at, tri[t + i], tri[t + j]); assert.ok(Math.abs(l - long(open, tri[t + i], tri[t + j])) < 0.03 * l, 'a triangle keeps its shape'); }
  // (its end stands as steep as an arc of the double radius has it)
  const e = 3 * (3 * N), f = e - 9, steep = Math.atan2(at[e + 2] - at[f + 2], at[e] - at[f]);
  assert.ok(Math.abs(steep - all / 4) < 0.08, `${steep}`);
  // one point in three, for who only asks how far it reaches: at the places where they are in the whole
  const some = new Float32Array(closed.length); unbend.at(0.5, some, 3);
  for (let i = 0; i < closed.length / 3; i += 3) for (let k = 0; k < 3; k++) assert.equal(some[3 * i + k], at[3 * i + k]);
});

test('no piece of the making goes on for long: a rest comes before the next picture is due', () => {
  for (const name of ['oo', 'xx', '632']) {
    // (what lies between two rests is the same each time: the shortest of as many runs as it takes is its own work, and not what else the machine does. A piece that is long is so in
    // each of them, and the longest is about a hundredth of the whole. Three runs were too few where the machine had no memory left: one piece of 632 was held up in all three)
    const own = [];
    let most = Infinity, all = 0;
    for (let run = 0; run < 3 || (run < 12 && most >= 0.08 * all); run++) {
      const figure = paperOf(printedUnfold(makeModel(parseSignature(name)), { inverse: [1, 0, 0, 1] })), took = [];
      let last = worked();
      const rest = function* () { took.push(worked() - last); last = worked(); };
      whole(openParts(figure, { rest }));
      assert.equal(took.length, run ? own.length : took.length);
      took.forEach((ms, i) => { own[i] = Math.min(own[i] ?? ms, ms); });
      all = own.reduce((s, v) => s + v, 0); most = Math.max(...own);
    }
    assert.ok(own.length > 200, `${name}: ${own.length} rests`);
    assert.ok(most < 0.08 * all, `${name}: one of ${own.length} pieces takes ${most.toFixed(1)} of ${all.toFixed(1)} ms`);
  }
});

test('the parts of its mesh for the rule that a surface wears are made with the opening, and anew with another rule', () => {
  const model = makeModel(parseSignature('oo')), w = printedUnfold(model), made = (rule) => { while (makeSome(model, 0)); const o = openOf(model), shape = openShape(model, w, true); assert.equal(o.worn.rule, rule); assert.equal(shape.partsOf(rule), o.worn.made); return o; };
  const dark = skinPrint(model, 'quotient', { dark: true }), o = made(dark), { worn } = o;
  assert.deepEqual(Object.keys(worn.made), Object.keys(skinParts(dark, o, worn.home)));
  assert.deepEqual(worn.made.tri, skinParts(dark, o, worn.home).tri);
  assert.deepEqual(worn.made.places, skinParts(dark, o, worn.home).places);
  const light = skinPrint(model, 'quotient', { dark: false });
  assert.notEqual(light, dark);
  assert.equal(made(light), o);
  assert.notEqual(o.worn, worn);
  // (and nothing is made where all is there)
  assert.equal(makeSome(model, 0), false);
});

test('the page asks for the disc in use and then for the other, in one breath, and comes to an end with both', () => {
  // (page-print.js, makeOpening, while Unfold stands open. Each question threw away what the other had begun, and the page was at work without end: Thu 24 Dec 2026)
  for (const name of ['oo', '*642', 'o3']) {
    const model = makeModel(parseSignature(name));
    let turns = 0;
    while (makeSome(model, 4, 0) || makeSome(model, 4, 1)) assert.ok(++turns < 5000, `${name}: still at work after ${turns} turns`);
    for (const pole of [0, 1]) assert.ok(openOf(model, pole)?.copies.count > 1, `${name}, ${pole}`);
    assert.equal(makeSome(model, 0, 1) || makeSome(model, 0, 0), false, `${name}: something is left to make`);
  }
});

// (six openings are kept, and one surface that is seen from both sides with Unfold up has four of them: two sides, and two discs. Seen from behind the picture ends as the mirror image of how it does from the front (torus-print.js, toMiddle), so that one is asked
// for as well. Of ooo the front went first, once three other surfaces had been opened, and the next time it ended upside down; oooo turned by 76 degrees)
test('the opening of the front is kept for as long as that of the back, whatever is opened after them', () => {
  const kept = ({ m }) => [false, true].map((behind) => !!openOf(m, 1, behind)), seen = new Set(), others = ['532', '632', '2222', '333', '442', '222', '432', '22'].map((sig) => makeModel(parseSignature(sig)));
  for (const sig of ['oo', 'ooo']) {
    const { m, print } = openSheet(sig, { kind: 'quotient', eye: { az: 2.8, el: 0.3 } }), ends = print.toMiddle(); assert.deepEqual(kept({ m }), [true, true], sig);
    for (const other of others) {
      whole(makeOpen(other, 1, other.kind === 'S'));
      const [front, back] = kept({ m }); seen.add(`${front} ${back}`); assert.ok(front || !back, `${sig}: the back is kept, and the front is not`);
      if (back) print.toMiddle().forEach((v, i) => assert.ok(Math.abs(v - ends[i]) < 1e-9, `${sig}: it ends by ${print.toMiddle().map((x) => x.toFixed(2))}, and did by ${ends.map((x) => x.toFixed(2))}`));
    }
  }
  assert.deepEqual([...seen].sort(), ['false false', 'true false', 'true true'], 'six are kept and no more');
});
