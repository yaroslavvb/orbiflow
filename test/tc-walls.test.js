// The walls that "Time + Color" reads a hyperbolic surface's generators off (src/tc-walls.js): the surface's own, to the last digit and none of them missing, where the fluid's piece has its far ones as products of others and stops looking for
// more once the picture is right. Until Tue 29 Dec 2026 the generators went by the fluid's: one in ten of the typed names with a cusp or a funnel, and every ring with four corners and more on both its edges, lacked one or some of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, makeModel, parseSignature, setLen } from '../src/model.js';
import { I3, mul } from '../src/hyp.js';
import { baseFluidDomain, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { orderWords, tcChecker, tcGroup, tcMend, tcRelations, tcRows, tcTurnings, tcWallWords } from '../src/tc-kernel.js';
import { cayleyBall, latticeAdd, latticeHas, mapBall, permId, relationLattice, twistSums } from '../src/tc-group.js';
import { wallsTold } from '../src/tc-walls.js';
import { KEPT, alike, elsewhere, listOf, told } from './_tc-lists.js';
import { rng } from './support.js';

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

test('and so they are all that an assignment is asked by, permutations and times: none that passes breaks a relation of the ball, and no ball is made for it', () => {
  // (that ball was made at the first press on a color of every surface, and at a link that has some: 0.1 s of 0.3 over the catalogue on a lab machine)
  let passed = 0, refused = 0;
  for (const name of ['oo', 'ooo', '3333', '*2223', '23*45', 'oiii', 'of*2', '*642', '237', 'o33', '2*2*2', 'xxx', '*ii*i3', '22222']) {
    const base = pieceOf(name), grp = tcGroup(base), { kind, p0, std, reach, walls } = grp, ball = cayleyBall(kind, p0, std.map(({ M }) => M), { maxDepth: 8, maxCount: 5000, reach, tell: walls.tell }), check = tcChecker(base, 0), lot = rng(name.length + 7);
    for (let k = 0; k < 24; k++) {
      // (three in four of them mended until they fit, and then half with the times by lot as well)
      const n = 2 + (k % 3), parts = 1 + (k % 4), some = () => permId(n).map((c) => [lot(), c]).sort(([a], [b]) => a - b).map(([, c]) => c), fit = k % 4 ? tcMend(base, 0, std.map((_, i) => ({ p: i ? permId(n) : some(), t: 0 })), 1, 0) : { ok: false };
      const images = std.map((_, i) => ({ p: fit.ok ? fit.perms[i] : some(), t: k % 2 ? 0 : Math.floor(parts * lot()) })), ok = check(images, parts).ok;
      if (ok) assert.ok(mapBall(ball, images, parts).ok, `${name}: ${JSON.stringify(images)}`);
      if (ok) passed++; else refused++;
    }
    assert.ok(!grp._checkBall, `${name}: a ball was made`);
  }
  assert.ok(passed > 100 && refused > 100, `${passed} pass and ${refused} are refused`);
});

test('a motion is told again only where the walk stays within its reach: the generators of a piece whose walls are far off cost no more than they did', () => {
  // (a slid oo∗5∗8495, with generators up to 13.6 units off: for its card 15,000 motions were told, 0.4 s of an M4, where main took 0.07. A thousand or two are enough)
  const base = baseFluidDomain(decode('k=oo*5*8495&p=aAe.cCz.yxf.fwg.gvh.dDh.dbi.iej.cjB&c=1.06845_-0.09863_1_o0/2_-0.16619_2_o1/0.83097_0_3_c0/2.74344_-0.2283_4_c1/3.6_-0.25054_0/2.4_0_0_a1/2.4_0_0_a1/2.4_0.25_0_a1/9.42772_0.28215_5/2.00748_0.24121_6')), grp = tcGroup(base), { tell } = grp.walls;
  let told = 0;
  grp.walls.tell = (g) => { told++; return tell(g); };
  assert.ok(grp.std.length > 5 && tcRows(base, 0).length > 0 && tcRelations(base).whole);
  assert.ok(farOf(grp.std.reduce((far, { M }) => (M[8] > far[8] ? M : far), I3)) > 13 && told < 3000, `${told} told`);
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

test('and of names as long as they may be, with eight corners on a mirror and high orders, in every browser alike; and where a wall is beyond all digits that is found out at once', () => {
  // (their last walls stand 19 to 22 units off, where two of them are all but one line. Until Wed 30 Dec 2026 where they cross was told by the place of one of them alone, a twentieth of a unit beside itself: 62 of 290 such names had one list in
  // one browser and another in the next. And on *3333333333*2222222222, whose walls stand 40 units off, the search for one that was missing held the page for ten seconds and more)
  const other = [];
  for (const [name, gens] of [['*7666646*iix', 12], ['o76*7643(19)(29)(23)3', 13], ['i6564664(28)4*(16)(19)36666(29)', 19], ['4353i726*i63262(16)5*5ii44*55', 27], ['*22222222*22222222', 19], ['ooo25*36*i2(29)*6(13)5(16)7i23', 26], ['iiiiiiiiiiiiiii', 19], ['oo54i274637i*6i5ix', 30], ['oi335(26)333634*i6*6467i', 29]]) {
    const base = pieceOf(name), own = [...base.geo.st.orders, ...base.geo.st.corners], here = listOf(makeModel(parseSignature(name)));
    if (here.length !== gens || !tcRelations(base).whole) other.push(`${name}: ${here.length} for ${gens}`);
    // (and each turn is of an order that the surface has)
    for (const { what: { type, order } } of tcGroup(base).std) if (type === 'turn' && !own.some((n) => order > 1 && n % order === 0)) other.push(`${name}: a turn of the order ${order}`);
    for (const seed of [1, 2, 3, 4, 5]) { const there = elsewhere(seed, () => listOf(makeModel(parseSignature(name))), 2); if (!alike(here, there)) other.push(`${name}: ${told(here)}; there ${told(there)}`); }
  }
  assert.deepEqual(other, []);
  const { hypot } = Math, base = pieceOf('*3333333333*2222222222');
  let asked = 0;
  Math.hypot = (...a) => { asked++; return hypot(...a); };
  try { assert.equal(wallsTold(base).whole, false); } finally { Math.hypot = hypot; }
  assert.ok(asked < 3e6, `${asked} lengths taken`);
});

test('a tube has its walls to the last digits as well, whatever its Length: the way back over one undoes the way there, and what fits at one Length fits at all', () => {
  // (a tube has no tiles that its walls could be told by, and needs none: each is a slide along its waist, seen from the piece's own point. They were put right twice over, and past a Length of 6.3 that took their last digits: on f∗ the
  // two ways lay up to five thousandths apart, and at one Length in a hundred the page said that the generators do not reach every wall, one in twenty until Tue 29 Dec 2026. So under the slider the colours came and went)
  const lengths = Array.from({ length: 161 }, (_, i) => 0.6 + i / 25), off = {}, plain = {};
  tcSetRetryMs(0);
  for (const [sig, texts] of [['ff', ['c3.1', 't4.1']], ['f*', ['c3.0.1', 'c2.1.0', 't4.2.1']], ['fx', ['c3.1', 't4.1']], ['22f', ['c2.1.0', 't2.1.1']]]) {
    const m = makeModel(parseSignature(sig)), [{ id }] = cutsOf(m);
    for (const len of lengths) {
      setLen(m, id, len);
      const base = baseFluidDomain(m);
      for (const { g } of base.walls) off[sig] = Math.max(off[sig] || 0, Math.min(...base.walls.map(({ g: h }) => Math.max(...mul(g, h).map((x, i) => Math.abs(x - I3[i]))))));
      for (const text of texts) {
        tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
        if (!tcPlanOn(m, base)) (plain[sig] ??= []).push(`${text} at ${len.toFixed(2)}: ${tcInfo().problem}`);
      }
    }
  }
  tcClear();
  assert.deepEqual(plain, {});
  // (4.3e-3 on f∗ before)
  for (const sig of ['ff', 'f*', 'fx']) assert.ok(off[sig] < 1e-8, `${sig}: the way there and back ends ${off[sig].toExponential(1)} beside nothing`);
});
