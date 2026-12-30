// The walls that "Time + Color" reads a hyperbolic surface's generators off (src/tc-walls.js): the surface's own, to the last digit and none of them missing, where the fluid's piece has its far ones as products of others and stops looking for
// more once the picture is right. Until Tue 29 Dec 2026 the generators went by the fluid's: one in ten of the typed names with a cusp or a funnel, and every ring with four corners and more on both its edges, lacked one or some of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { I3, mul } from '../src/hyp.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { orderWords, tcGroup, tcRelations, tcRows, tcTurnings, tcWallWords } from '../src/tc-kernel.js';
import { cayleyBall, latticeAdd, latticeHas, relationLattice, twistSums } from '../src/tc-group.js';
import { wallsTold } from '../src/tc-walls.js';
import { KEPT } from './_tc-lists.js';

const pieceOf = (name) => baseFluidDomain(makeModel(parseSignature(name)));
const farOf = (g) => Math.acosh(g[8]);

test('round every corner of the piece the motions across its walls make nothing, a hundred times and more nearer to it than the fluid\'s own', () => {
  // (the fluid's on oooo: 7e-4 beside it, and told 7e-8)
  for (const [sig, most] of [['oo', 1e-10], ['ooo', 1e-8], ['oooo', 1e-5], ['ooooo', 1e-5], ['oox', 1e-8], ['oiii', 1e-9], ['of*2', 1e-9], ['3333', 1e-11], ['234567', 1e-8]]) {
    const { all, own, rounds } = wallsTold(pieceOf(sig)), off = Math.max(...rounds.map((word) => Math.max(...word.reduce((M, i) => mul(M, all[own[i]]), I3).map((x, i) => Math.abs(x - I3[i])))));
    assert.ok(rounds.length > 0 && off < most, `${sig}: ${rounds.length} corners, the worst ${off.toExponential(1)} beside nothing`);
  }
});

test('they are the fluid\'s own walls, each a hair beside its place, and after them those that it lacks; and the fluid\'s stay as they are, to the last bit', () => {
  for (const [name, lacks] of [['oooo', 0], ['3333', 0], ['ooooooo', 0], ['23i', 0], ['*44*3', 1], ['o49*3x', 2], ['ff*i23', 1], ['62*24*6ii', 2], ['*345*345', 1], ['*2345*2345', 4], ['*4243*8348', 4]]) {
    const base = pieceOf(name), was = JSON.stringify(base.walls), grp = tcGroup(base), { all, own, whole } = grp.walls;
    assert.ok(grp.std.length > 0 && whole, name);
    assert.equal(JSON.stringify(base.walls), was, `${name}: the piece itself is not touched`);
    assert.deepEqual(grp.faces, base.walls.map(({ g }) => Array.from(g)), name);
    base.walls.forEach(({ g }, i) => { const z = g[8] * all[i][8] - g[2] * all[i][2] - g[5] * all[i][5]; assert.ok(z - 1 < 1e-3 + 1e-15 * g[8] * g[8], `${name}: wall ${i}, ${farOf(g).toFixed(1)} off`); });
    assert.equal(all.length - base.walls.length, lacks, `${name}: ${all.slice(base.walls.length).map((g) => farOf(g).toFixed(2))} off`);
    assert.deepEqual(own.filter((i) => i >= base.walls.length), all.map((_, i) => i).slice(base.walls.length), `${name}: each has a side`);
  }
});

test('the corners of the piece say all the relations: a ball of six thousand motions knows no other, and with time turned round neither', () => {
  // (that ball was made for every surface that the card was opened on, and took half of what the card asks for: 0.33 s of 0.63 over the catalogue)
  const inside = (rows, all) => { const basis = []; for (const v of all) latticeAdd(basis, v); return rows.every((v) => latticeHas(basis, v)); };
  let ways = 0;
  for (const name of ['oo', 'ooo', '3333', '*2223', '23*45', 'oiii', 'of*2', '*642', '234', 'o33', '2*2*2', 'xxx', '*ii*i3', '22222']) {
    const base = pieceOf(name), { kind, p0, std, reach, walls } = tcGroup(base), gens = std.map(({ M }) => M), ball = cayleyBall(kind, p0, gens, { maxDepth: 9, maxCount: 6000, reach, tell: walls.tell });
    for (const rev of tcTurnings(base).list.slice(0, 8)) {
      const signs = rev.map((x) => (x ? -1 : 1)), rows = tcRows(base, 0, rev);
      const there = [...relationLattice(ball, signs), ...orderWords(kind, gens, walls.tell).map(({ w, n }) => twistSums(Array.from({ length: n }, () => w).flat(), signs, gens.length).c)];
      assert.ok(inside(there, rows), `${name}, ${rev.join('')}: the ball has a relation that the corners have not`);
      ways++;
    }
  }
  assert.ok(ways > 60, `${ways} ways that time can run`);
});

test('two surfaces whose fluid\'s pieces have the same walls to the last bit have a group each', () => {
  // (what is kept of a piece, for one that is built again, was found by those walls alone: the second of these had the first one's generators, and its cones and corners)
  for (const [a, b] of [['ff*33i', 'ff*4ii'], ['i*46ix', 'i*5i8x'], ['ff*i23', 'ff*4i3'], ['if*48i', 'if*33i']]) {
    const [A, B] = [pieceOf(a), pieceOf(b)];
    assert.equal(JSON.stringify(A.walls), JSON.stringify(B.walls), `${a} and ${b}`);
    assert.notEqual(tcGroup(A), tcGroup(B)); assert.equal(tcGroup(pieceOf(a)), tcGroup(A), 'built again it has the group it had');
    assert.notDeepEqual(tcGroup(A).walls.all.slice(A.walls.length), tcGroup(B).walls.all.slice(B.walls.length), `${a} and ${b}: the ones they lack`);
  }
});

test('they make the whole group of every surface that one may type, and each wall is a word in the generators', () => {
  const not = [];
  let lacking = 0;
  for (const name of [...Object.keys(KEPT.catalogue), ...Object.keys(KEPT.ends), ...Object.keys(KEPT.closed).slice(0, 120), 'ooooooooo', '*2333*336', '*3348*4327', '*2(11)86*8(12)52', '2*222222222222', 'i*222222222222', 'iiiiiiiiii', 'i2i2i2i2i2', '2222222222222222']) {
    const base = pieceOf(name);
    if (base?.kind !== 'H') continue;
    if (!tcRelations(base).whole || !tcWallWords(base).every(Boolean)) not.push(name);
    if (tcGroup(base).walls.all.length > base.walls.length) lacking++;
  }
  assert.deepEqual(not, []);
  assert.ok(lacking > 15, `${lacking} of them have walls that the fluid's piece lacks`);
});
