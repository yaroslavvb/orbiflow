// tc-group.test.js — the generators of a group, its relations, and the maps into Z/n and into permutations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mul3, apply3, invIso, cayleyBall, relationLattice, offsetsFit, offsetsWith, offsetsOpen, countOpen, describeIso, dirichletFaces,
  standardGens, smallerSets, mapBall, permShift, permCycles, permMul, permInv, wordText, reduceWord, imageOf, latticeAdd,
} from '../src/tc-group.js';
import { FLIP_Y, flipOf, horo, inv, mdot, mul, rot, tidyDistantInto, tx, ty } from '../src/hyp.js';
import { rng } from './support.js';

const PI = Math.PI;
// --- the plane: mirrors, turns, slides
const mirrorE = (px, py, ang) => {                       // the mirror in the line through (px, py) at the angle ang
  const c = Math.cos(2 * ang), s = Math.sin(2 * ang);
  return [c, s, px - c * px - s * py, s, -c, py - s * px + c * py, 0, 0, 1];
};
const slideE = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
const turnE = (px, py, a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, px - c * px + s * py, s, c, py - s * px - c * py, 0, 0, 1]; };
// --- the sphere
const mirrorS = (n) => { const l = Math.hypot(...n), u = n.map((x) => x / l); return [1 - 2 * u[0] * u[0], -2 * u[0] * u[1], -2 * u[0] * u[2], -2 * u[1] * u[0], 1 - 2 * u[1] * u[1], -2 * u[1] * u[2], -2 * u[2] * u[0], -2 * u[2] * u[1], 1 - 2 * u[2] * u[2]]; };
// --- the hyperbolic plane: the mirror in the line with the unit normal n (⟨n, n⟩ = 1 for x² + y² − z²)
const mirrorH = (n) => { const j = [n[0], n[1], -n[2]]; return [1 - 2 * n[0] * j[0], -2 * n[0] * j[1], -2 * n[0] * j[2], -2 * n[1] * j[0], 1 - 2 * n[1] * j[1], -2 * n[1] * j[2], -2 * n[2] * j[0], -2 * n[2] * j[1], 1 - 2 * n[2] * j[2]]; };
const triangleH = (p, q, r) => {
  // mirrors of a triangle with the angles π/p at the origin, π/q and π/r: the x-axis, the line at π/p, and a third
  const d = Math.acosh((Math.cos(PI / q) + Math.cos(PI / p) * Math.cos(PI / r)) / (Math.sin(PI / p) * Math.sin(PI / r)));
  // third line: meets the x-axis at the angle π/r at the distance d from the origin
  const a = PI / r, n3 = [Math.sin(a) * Math.cosh(d), Math.cos(a), Math.sin(a) * Math.sinh(d)];
  return [mirrorH([0, 1, 0]), mirrorH([-Math.sin(PI / p), Math.cos(PI / p), 0]), mirrorH(n3)];
};
const ptH = (r, th) => [Math.sinh(r) * Math.cos(th), Math.sinh(r) * Math.sin(th), Math.cosh(r)];

const star632 = () => [mirrorE(0, 0, 0), mirrorE(0, 0, PI / 6), mirrorE(1, 0, PI / 2)];
const P632 = [0.7, 0.2, 1];

test('a ball of ∗632: the relations give its maps into Z/2 and no others', () => {
  const ball = cayleyBall('E', P632, star632(), { maxDepth: 8 });
  assert.ok(ball.list.length > 50);
  const rows = relationLattice(ball);
  // a, b, c are their own inverses; (a b)⁶, (a c)², (b c)³: b and c have the same offset
  for (const d of [[0, 0, 0], [1, 0, 0], [0, 1, 1], [1, 1, 1]]) assert.ok(offsetsFit(rows, d, 2), d.join(''));
  for (const d of [[0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1]]) assert.ok(!offsetsFit(rows, d, 2), d.join(''));
  // no map onto Z/3: a mirror's offset is its own negative
  for (let x = 0; x < 27; x++) { const d = [x % 3, Math.floor(x / 3) % 3, Math.floor(x / 9)]; assert.equal(offsetsFit(rows, d, 3), x === 0); }
  assert.deepEqual(offsetsOpen(rows, 3, 2, 0), [0, 1]);
  assert.deepEqual(offsetsOpen(rows, 3, 4, 0), [0, 2]);
  // giving b the offset 1 takes c along
  assert.deepEqual(offsetsWith(rows, [0, 0, 0], 2, 1, 1), [0, 1, 1]);
});

// His note of Fri 11 Dec 2026, 11:36: "if a period has no possible settings, gray it out". A count has something to
// set where some generator can take an offset other than 0.
test('which counts have anything to set: ∗632 the even ones, 333 the multiples of three, the torus all', () => {
  const counts = [2, 3, 4, 5, 6, 7, 8, 12], open = (rows, k) => counts.filter((n) => countOpen(rows, k, n)).join();
  const r632 = relationLattice(cayleyBall('E', P632, star632(), { maxDepth: 8 }));
  assert.equal(open(r632, 3), '2,4,6,8,12', 'mirrors: an offset is its own negative, so only a half fits');
  const g333 = [turnE(0, 0, 2 * PI / 3), turnE(1, 0, 2 * PI / 3)];
  const r333 = relationLattice(cayleyBall('E', [0.31, 0.17, 1], g333, { maxDepth: 8 }));
  assert.equal(open(r333, 2), '3,6,12', 'turns by a third: thirds, and the counts that hold thirds');
  const rO = relationLattice(cayleyBall('E', [0.3, 0.2, 1], [slideE(1, 0), slideE(0.3, 1.1)], { maxDepth: 6 }));
  assert.equal(open(rO, 2), counts.join(), 'two slides that commute: any offsets fit');
  assert.equal(countOpen([], 0, 2), false, 'no generator, nothing to set');
});

test('the rotations 333 map onto Z/3; 632 onto Z/6', () => {
  // 333: turns by a third about the three corners of an equilateral triangle
  const h = Math.sqrt(3) / 2, g = [turnE(0, 0, 2 * PI / 3), turnE(1, 0, 2 * PI / 3)], p0 = [0.31, 0.17, 1];
  const rows = relationLattice(cayleyBall('E', p0, g, { maxDepth: 7 }));
  assert.ok(offsetsFit(rows, [1, 1], 3) && offsetsFit(rows, [1, 2], 3) && offsetsFit(rows, [0, 1], 3));
  assert.ok(!offsetsFit(rows, [1, 0], 2));
  const g6 = [turnE(0, 0, PI / 3), turnE(1, 0, PI)], rows6 = relationLattice(cayleyBall('E', p0, g6, { maxDepth: 8 }));
  // 632 = ⟨r, s | r⁶, s², (r s)³⟩: into Z/6, r ↦ x and s ↦ y with 6x = 2y = 3(x + y) = 0: y = 3x… x + y even
  assert.ok(offsetsFit(rows6, [1, 3], 6));
  assert.ok(offsetsFit(rows6, [2, 0], 6));
  assert.ok(!offsetsFit(rows6, [1, 0], 6));
  assert.ok(!offsetsFit(rows6, [0, 3], 6));
  void h;
});

test('the torus o: any two offsets fit', () => {
  const rows = relationLattice(cayleyBall('E', [0.1, 0.2, 1], [slideE(1, 0), slideE(0.3, 1.1)], { maxDepth: 5 }));
  assert.equal(rows.length, 0);
  assert.ok(offsetsFit(rows, [5, 7], 12));
});

test('∗532 on the sphere: 120 elements, one map onto Z/2', () => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const gens = [mirrorS([1, 0, 0]), mirrorS([0, 1, 0]), mirrorS([phi, -1, 1 / phi].map((x) => x / 2))];   // (the usual icosahedral mirrors)
  const p0 = (() => { const v = [0.31, 0.12, 0.94], l = Math.hypot(...v); return v.map((x) => x / l); })();
  const ball = cayleyBall('S', p0, gens, { maxDepth: 20 });
  assert.equal(ball.list.length, 120);
  const rows = relationLattice(ball);
  assert.ok(offsetsFit(rows, [1, 1, 1], 2));
  let fits = 0; for (let x = 0; x < 8; x++) if (offsetsFit(rows, [x & 1, (x >> 1) & 1, (x >> 2) & 1], 2)) fits++;
  assert.equal(fits, 2);
  // the walls of the piece round p0 are the three mirrors
  const faces = dirichletFaces('S', p0, ball.list.map((e) => e.M));
  assert.equal(faces.length, 3);
  for (const f of faces) assert.equal(describeIso('S', ball.list[f].M).type, 'mirror');
  const std = standardGens('S', p0, faces.map((f) => ball.list[f].M));
  assert.equal(std.length, 3);
  // fewer: two generators give all of ∗532
  const small = smallerSets('S', p0, std.map((g) => g.M));
  assert.equal(small.length, 1);
  assert.equal(small[0].mats.length, 2);
  const again = cayleyBall('S', p0, small[0].mats, { maxDepth: 30 });
  assert.equal(again.list.length, 120);
});

test('∗237: the only map into Z/n is the one that tells the two sides apart', () => {
  const gens = triangleH(7, 3, 2), p0 = ptH(0.2, 0.2);
  const ball = cayleyBall('H', p0, gens, { maxDepth: 9, reach: 6 });
  const rows = relationLattice(ball);
  let fits = 0; for (let x = 0; x < 8; x++) if (offsetsFit(rows, [x & 1, (x >> 1) & 1, (x >> 2) & 1], 2)) fits++;
  assert.equal(fits, 2);
  assert.ok(offsetsFit(rows, [1, 1, 1], 2));
  for (const g of gens) assert.equal(describeIso('H', g).type, 'mirror');
  const ab = describeIso('H', mul3(gens[0], gens[1]));
  assert.equal(ab.type, 'turn'); assert.equal(ab.order, 7);
  assert.ok(Math.hypot(ab.centre[0], ab.centre[1]) < 1e-9);
  const small = smallerSets('H', p0, gens, { reach: 5 });
  assert.equal(small.length, 1);
  assert.equal(small[0].mats.length, 2);
});

test('what a motion of the hyperbolic plane is, it is however far it leads: a turn keeps its order and its point, a slide and a glide their length, and a mirror is one', () => {
  // (until Wed 30 Dec 2026 the numbers of the matrix were asked, which have no digits left for it far out: a turn twelve units off had no order in one browser, and the 688th part of a round in the next)
  const lot = rng(30), wrong = [], ask = (told, P, near, type, more) => {
    const g = mul(mul(P, near), inv(P)), M = g[8] < 50 ? g : tidyDistantInto([], g, flipOf(near) < 0), what = describeIso('H', M), off = Math.acosh(M[8]).toFixed(1);
    if (what.type !== type || !more(what)) wrong.push(`${told} ${off} off: ${what.type} ${what.order ?? ''} ${what.angle ?? what.length ?? ''}`);
  };
  for (let i = 0; i < 1500; i++) {
    const at = 9 * lot(), P = mul(rot(6.3 * lot()), mul(tx(at), rot(6.3 * lot()))), n = 2 + Math.floor(97 * lot()), by = (i % 2 ? 1 : -1) * (2 * PI / n), len = 0.06 * 100 ** lot(), place = apply3(P, [0, 0, 1]);
    ask(`a turn by ${by}`, P, rot(by), 'turn', (w) => w.order === n && Math.abs(Math.abs(w.angle) - Math.abs(by)) < 1e-6 && (n === 2 || w.angle * by > 0) && -mdot(place, w.centre) - 1 < 1e-6);
    ask(`a slide of ${len}`, P, tx(len), 'slide', (w) => Math.abs(w.length - len) < 1e-6);
    ask(`a glide of ${len}`, P, mul(tx(len), FLIP_Y), 'glide', (w) => Math.abs(w.length - len) < 1e-6);
    ask('a mirror', P, FLIP_Y, 'mirror', (w) => Math.abs(mdot(place, w.axis)) < 1e-6 * place[2]);
    ask('a turn round a cusp', P, horo(1), 'limit', () => true);
    // (and a long slide whose line goes through the middle, or all but)
    ask('a long slide', mul(rot(6.3 * lot()), ty([0, 1e-12, 1e-5, 0.3][i % 4])), tx(7.7 + 6 * lot()), 'slide', (w) => Math.abs(Math.hypot(w.axis[0], w.axis[1]) - Math.cosh([0, 0, 0, 0.3][i % 4])) < 1e-6);
  }
  assert.deepEqual(wrong.slice(0, 8), [], `${wrong.length} of 9000`);
});

test('∗238 in three colours: the mirrors swap as the page has them, and a wrong swap is told', () => {
  const [a, b, c] = triangleH(8, 3, 2), p0 = ptH(0.2, 0.15);
  // a, b meet at π/8; a, c at π/2; b, c at π/3. (b c)³: b and c swap overlapping pairs; a commutes with c… a keeps all.
  const ball = cayleyBall('H', p0, [a, b, c], { maxDepth: 10, reach: 6 });
  const id = [0, 1, 2], good = [{ p: id, t: 0 }, { p: [1, 0, 2], t: 0 }, { p: [0, 2, 1], t: 0 }];
  const r = mapBall(ball, good, 1);
  assert.ok(r.ok);
  const bad = mapBall(ball, [{ p: [1, 0, 2], t: 0 }, { p: [1, 0, 2], t: 0 }, { p: [0, 2, 1], t: 0 }], 1);
  assert.ok(!bad.ok);
  assert.ok(bad.bad.length > 0);
  // the image: all six permutations
  assert.equal(imageOf(good, 1).list.length, 6);
  // with a time offset of a half on every mirror (the turns keep the time): every permutation at either time, since
  // the mirror a keeps the colours and costs a half
  const timed = good.map((g) => ({ p: g.p, t: 1 }));
  assert.ok(mapBall(ball, timed, 2).ok);
  assert.equal(imageOf(timed, 2).list.length, 12);
  void permInv; void permMul;
});

test('describeIso in the plane', () => {
  const m = describeIso('E', mirrorE(1, 2, 0.3));
  assert.equal(m.type, 'mirror');
  assert.ok(Math.abs(m.axis.dir[0] - Math.cos(0.3)) < 1e-9 && Math.abs(m.axis.dir[1] - Math.sin(0.3)) < 1e-9);
  // the axis passes through (1, 2)
  const dx = 1 - m.axis.at[0], dy = 2 - m.axis.at[1];
  assert.ok(Math.abs(dx * m.axis.dir[1] - dy * m.axis.dir[0]) < 1e-9);
  const t = describeIso('E', turnE(1, 2, 2 * PI / 3));
  assert.equal(t.type, 'turn'); assert.equal(t.order, 3);
  assert.ok(Math.hypot(t.centre[0] - 1, t.centre[1] - 2) < 1e-9);
  const gl = describeIso('E', mul3(slideE(0.5, 0), mirrorE(0, 0, 0)));
  assert.equal(gl.type, 'glide'); assert.ok(Math.abs(gl.length - 0.5) < 1e-9);
  assert.equal(describeIso('E', slideE(0.5, 0.1)).type, 'slide');
});

test('the standard generators of wallpaper groups from their walls', () => {
  const ball = cayleyBall('E', P632, star632(), { maxDepth: 6 });
  const els = ball.list.map((e) => e.M), faces = dirichletFaces('E', P632, els);
  assert.equal(faces.length, 3);
  const std = standardGens('E', P632, faces.map((f) => els[f]));
  assert.deepEqual(std.map((g) => g.what.type), ['mirror', 'mirror', 'mirror']);
  const small = smallerSets('E', P632, std.map((g) => g.M));
  assert.equal(small.length, 1);
  const kinds = small[0].mats.map((M) => describeIso('E', M)).map((w) => w.type + (w.order || '')).sort();
  assert.deepEqual(kinds, ['mirror', 'turn6']);
  // 632: of the three turns, two are kept, the sixth-turn first
  const p0 = [0.31, 0.17, 1], b6 = cayleyBall('E', p0, [turnE(0, 0, PI / 3), turnE(1, 0, PI)], { maxDepth: 6 });
  const e6 = b6.list.map((e) => e.M), f6 = dirichletFaces('E', p0, e6), s6 = standardGens('E', p0, f6.map((f) => e6[f]));
  assert.deepEqual(s6.map((g) => g.what.order), [6, 3]);
  assert.ok(s6.every((g) => g.what.angle > 0));
});

test('words and permutations in print', () => {
  assert.equal(permCycles([1, 0, 2]), '(1 2)');
  assert.equal(permCycles(permShift(3, 1)), '(1 2 3)');
  assert.equal(permCycles([0, 1, 2]), 'e');
  assert.equal(wordText([[0, 1], [1, 1], [0, 1], [1, 1], [0, 1], [1, 1]]), '(a b)³');
  assert.equal(wordText([[0, 1], [0, 1]]), 'a²');
  assert.equal(wordText([[0, 1], [1, -1]]), 'a b⁻¹');
  assert.deepEqual(reduceWord([[0, 1], [1, 1], [1, -1], [0, -1], [2, 1]]), [[2, 1]]);
  const basis = [];
  latticeAdd(basis, [2, 0]); latticeAdd(basis, [3, 3]); latticeAdd(basis, [0, 2]);
  // the lattice of (2,0), (3,3), (0,2): it holds (1, 1)
  assert.ok(basis.some((r) => r.piv === 0 && r.v[0] === 1));
  void apply3; void invIso;
});
