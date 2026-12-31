// "Time + Color" with time turned round: the symmetries of a space-time crystal.
//
// His words, typed Sat 19 Dec 2026: "To my color and time controls, also support generic space-time crystal. It's not
// only that I have offsets, but I also can do negation of time (as described in https://arxiv.org/abs/1703.03388).
// Under the color/time control, design a proper UI that lets me all explore time reversal symmetries, and give a
// corresponding solver which works with clocks and jets."
//
// A generator's part in time is then a motion of the period's circle, t ↦ ±t + τ, and the law is
//     ink(g x, ±t + τ(g) T / m) = σ(g) · ink(x, t).
// What is checked here, without a screen: that the values multiply as such motions do (tc-group.js); that the solver
// (which generators may turn time round, which offsets then fit, the nearest ones that do) agrees with a search of
// every case, and with the checker that multiplies the group's relations out; that the address keeps it; that the
// Clocks have the law exactly and the Jets have it in everything that drives the fluid; that the fluid is held to the
// half that keeps time's direction, and what the page says of the rest; and what the pencil and the Draw print make of it.
//
// The list the rule is swept over (principle 0): surfaces of the sphere, the plane and the hyperbolic plane; with
// mirrors, turns, glides, slides, handles and a cross-cap; friezes and rosettes; every way of turning time round that
// each one has (64 at the most), with the period cut in 2, 3, 4 and 6.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel, setLen, sigOf } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs, strokeSplats, strokeEchoes, foldPoint, foldSpherePoint } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcText, tcInfo, tcImages, tcIsPlain, tcEffective, tcTurns, tcGet, TC_PERIOD } from '../src/tc-store.js';
import {
  tcGroup, tcGens, tcGenSets, tcRows, tcCheck, tcTurnings, tcTurnsFit, tcRelations, tcLocate, valueOfWord, heldSet,
} from '../src/tc-kernel.js';
import {
  apply3, mul3, invIso, I3, permId, valKey, valMul, valInv, valIsId, valDir, valTime, twistSums, offsetsFit, offsetsNear, offsetsOpen, offsetsWith,
  solvedRows, turningsOf, imageOf, cayleyBall, relationLattice, mapBall,
} from '../src/tc-group.js';
import { clockAt, clockCopies, clockDist, clockPhase, clockBack, fillSpan, fillSweep, fillSweepBack, CLOCK_PERIOD } from '../src/clocks.js';
import { buildJets, jetPackets, tcClock, jetLook, setJetLook, easeJets, TUNE, WELL_ON } from '../src/jets.js';
import { copyTime, copyLag, solveCannon, closedOf, cannonWay, DRAW_PERIOD } from '../src/draw-motion.js';
import { fixPoint, step, turned, someDir } from '../src/draw-geom.js';
import { makeElement, foldItem } from '../src/draw-model.js';
import { computeFlatTcSublattice } from '../src/plane-sublattice.js';
import { subgroupSearch } from '../src/tc-subgroups.js';
import { tcSummary, timeDirSvg, tcKeyOff } from '../src/tc-ui.js';
import { createStrokeRound, strokePeriod } from '../src/stroke-round.js';
import { lawSaid } from '../src/fluid-settings.js';
import { lay as layClocks, rnd } from './_draw-helpers.js';
import { tcSrc } from './support/page-src.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const mod = (x, n) => ((x % n) + n) % n;
const frac = (x) => x - Math.floor(x);
const wrapD = (x) => x - Math.round(x);
const id1 = permId(1);
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);

/** A surface's own piece, with nothing on. */
function baseOf(sig) {
  tcClear();
  const m = makeModel(sig), base = baseFluidDomain(m);
  return { m, base, grp: tcGroup(base) };
}
/** Every vector of k numbers below n. */
function* vectors(k, n) {
  const total = n ** k;
  for (let code = 0; code < total; code++) yield Array.from({ length: k }, (_, i) => Math.floor(code / n ** i) % n);
}
/** The values of an assignment given as turnings and offsets (no colours). */
const imagesOf = (rev, d) => d.map((t, i) => (rev[i] ? { p: id1, t, r: 1 } : { p: id1, t }));
/** The text of an assignment given as turnings and offsets: "t4.r1.0.r2". */
const textOf = (rev, d, m) => 't' + m + '.' + d.map((t, i) => (rev[i] ? 'r' : '') + t).join('.');

// ---------------------------------------------------------------------------------------------------------------
// the values

test('a value in time is a motion of the period\'s circle, t ↦ ±t + τ: the product is one motion after the other, and every value has its inverse', () => {
  for (const m of [2, 3, 4, 6, 12]) {
    const vals = [];
    for (let t = 0; t < m; t++) { vals.push({ p: id1, t }); vals.push({ p: id1, t, r: 1 }); }
    const act = (v, x) => mod((v.r ? -x : x) + v.t, m);                       // (the motion itself, in m-th parts)
    assert.equal(new Set(vals.map(valKey)).size, 2 * m, `in ${m} parts: ${2 * m} values, each with a key of its own`);
    for (const a of vals) {
      const ai = valInv(a, m);
      assert.ok(valIsId(valMul(a, ai, m)) && valIsId(valMul(ai, a, m)), `m ${m}: ${valKey(a)} and its inverse undo one another`);
      assert.equal(valDir(a), a.r ? -1 : 1);
      for (let x = 0; x < m; x++) {
        // (valTime: the home copy's time while the copy shows x, in periods: the motion undone)
        const home = valTime(a, m, x / m) * m;
        assert.equal(act(a, mod(Math.round(home), m)), x, `m ${m}: valTime undoes the motion of ${valKey(a)}`);
      }
      for (const b of vals) {
        const ab = valMul(a, b, m);
        for (let x = 0; x < m; x++) assert.equal(act(ab, x), act(a, act(b, x)), `m ${m}: (${valKey(a)})(${valKey(b)}) is first the second, then the first`);
        assert.equal(!!ab.r, !!a.r !== !!b.r, 'it turns time round when one of the two does');
        for (const c of vals.slice(0, 5)) assert.equal(valKey(valMul(ab, c, m)), valKey(valMul(a, valMul(b, c, m), m)), 'and the product does not mind the brackets');
      }
    }
    // (two that turn time round do not commute unless their offsets differ by half the circle or nothing)
    const a = { p: id1, t: 1, r: 1 }, b = { p: id1, t: 0, r: 1 };
    assert.equal(valKey(valMul(a, b, m)) === valKey(valMul(b, a, m)), mod(2, m) === 0, `m ${m}: two mirrors of time an m-th apart commute only where two m-ths are nothing`);
  }
  // a value that turns nothing has no `r` at all: its key and its tables are as they were before there were any
  assert.deepEqual(valMul({ p: [1, 0], t: 1 }, { p: [1, 0], t: 2 }, 4), { p: [0, 1], t: 3 });
  assert.equal(valKey({ p: [0, 1], t: 3 }), '0.1|3');
  assert.equal(valKey({ p: [0, 1], t: 3, r: 1 }), '0.1|3r');
  assert.deepEqual(valMul({ p: [1, 0], t: 1, r: 1 }, { p: [1, 0], t: 2, r: 1 }, 4), { p: [0, 1], t: 3 }, 'two turnings make none: t ↦ −(−t + 2) + 1');
  assert.deepEqual(valInv({ p: [1, 2, 0], t: 1, r: 1 }, 4), { p: [2, 0, 1], t: 1, r: 1 }, 'a mirror of time is its own inverse in time');
  // the permutations go along, as before
  const im = imageOf([{ p: [1, 0], t: 0, r: 1 }, { p: [0, 1], t: 1 }], 3, 96);
  assert.equal(im.list.length, 6, 'a colour swap that turns time round and a third of the period: the group of the triangle, the swap going with the turning');
  assert.equal(imageOf([{ p: [1, 0], t: 0 }, { p: [0, 1], t: 0, r: 1 }, { p: [0, 1], t: 1 }], 3, 96).list.length, 12, 'a swap of its own beside them: twice as many');
});

test('a word\'s offset is a sum of its letters\' offsets, each with the sign of the turnings before it (twistSums)', () => {
  const r = rnd(20261219);
  for (let trial = 0; trial < 400; trial++) {
    const k = 1 + Math.floor(4 * r()), m = [2, 3, 4, 5, 6, 8, 12][Math.floor(7 * r())];
    const rev = Array.from({ length: k }, () => (r() < 0.5 ? 1 : 0)), tau = Array.from({ length: k }, () => Math.floor(m * r()));
    const word = Array.from({ length: 1 + Math.floor(9 * r()) }, () => [Math.floor(k * r()), r() < 0.5 ? 1 : -1]);
    const images = imagesOf(rev, tau), v = valueOfWord(word, images, m);
    const { c, sign } = twistSums(word, rev.map((x) => (x ? -1 : 1)), k);
    assert.equal(mod(c.reduce((a, x, i) => a + x * tau[i], 0), m), v.t, `the word ${JSON.stringify(word)} under the turnings ${rev.join('')}: its offset`);
    assert.equal(sign < 0, !!v.r, 'and whether it turns time round');
    // with no turnings the numbers are the exponent sums
    const plain = twistSums(word, null, k).c, sums = new Array(k).fill(0);
    for (const [g, e] of word) sums[g] += e;
    assert.deepEqual(plain, sums);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// the solver

// How many ways each surface has of turning time round: the maps of its group into Z/2, counted by hand from the
// group's presentation. (∗632: the mirrors on either side of the corner of order 3 turn together: 2 × 2. 333: turns
// by a third never. 3∗3: the mirror alone. A torus: either slide. ∗237: all three mirrors together or none.
// A surface of two handles: any of its four slides.)
const TURNINGS = {
  '*632': 4, '*642': 8, '*333': 2, '333': 1, '3*3': 2, 'o': 4, '2222': 8, '**': 8, '*x': 4, 'xx': 4, '22x': 4, '*442': 8, '632': 2, '442': 4, '22*': 8,
  '*532': 2, '332': 1, '2*': 4, 'x': 2, '*237': 2, '237': 1, '2223': 4, '*2223': 8, '3333': 1, '33*23': 2, 'o33': 4, 'o2': 4, 'oo': 16,
  '4.': 2, '*4.': 4, '3.': 1, '*ii': 4, 'ii': 2,
};

test('which generators may turn time round: the maps of the group into Z/2, every one and no other, the one that turns nothing first', () => {
  for (const [sig, count] of Object.entries(TURNINGS)) {
    const { base } = baseOf(sig), sets = tcGenSets(base);
    for (let s = 0; s < sets.length; s++) {
      const k = sets[s].length, T = tcTurnings(base, s, 64), rows = tcRows(base, s);
      assert.equal(T.total, count, `${sig}, generator set ${s}: ${count} ways of turning time round (found ${T.total})`);
      assert.ok(T.all && T.list.length === count, `${sig}: all of them are listed`);
      assert.ok(T.list[0].every((x) => x === 0), `${sig}: the one that turns nothing is first`);
      const weight = (v) => v.reduce((a, x) => a + x, 0);
      assert.ok(T.list.every((v, i) => !i || weight(T.list[i - 1]) <= weight(v)), `${sig}: those that turn fewer generators come first`);
      // every one of them is a map of the group, by the checker that multiplies the relations out; and no other vector is
      const listed = new Set(T.list.map((v) => v.join('')));
      for (const v of vectors(k, 2)) {
        const fits = tcCheck(base, s, imagesOf(v, v.map(() => 0)), 2).ok;
        assert.equal(fits, listed.has(v.join('')), `${sig}, set ${s}: the turnings ${v.join('')} ${fits ? 'fit the group and are' : 'do not fit the group and are not'} listed`);
        assert.equal(tcTurnsFit(base, s, v), fits);
        assert.equal(offsetsFit(rows, v, 2), fits, `${sig}: a turning is a map into Z/2, held by the same rows as an offset in halves`);
      }
      // a generator's switch: gray exactly where no map turns it
      for (let i = 0; i < k; i++) {
        const can = offsetsOpen(rows, k, 2, i).length > 1;
        assert.equal(can, T.list.some((v) => v[i]), `${sig}, set ${s}: generator ${i} ${can ? 'can' : 'cannot'} turn time round`);
        // (and pressed, it takes with it the fewest others that must follow)
        const next = offsetsWith(rows, new Array(k).fill(0), 2, i, 1);
        assert.equal(!!next, can);
        if (next) {
          assert.ok(next[i] === 1 && listed.has(next.join('')), `${sig}: a press of generator ${i} gives a map of the group`);
          const least = Math.min(...T.list.filter((v) => v[i]).map(weight));
          assert.equal(weight(next), least, `${sig}: with as few followers as there can be (${next.join('')})`);
        }
      }
    }
  }
  tcClear();
});

test('turningsOf and solvedRows against a search of every case', () => {
  const r = rnd(7);
  for (let trial = 0; trial < 300; trial++) {
    const k = 1 + Math.floor(4 * r()), n = [2, 3, 4, 6, 8, 12][Math.floor(6 * r())];
    const rows = Array.from({ length: Math.floor(4 * r()) }, () => Array.from({ length: k }, () => Math.floor(7 * r()) - 3));
    const fits = [...vectors(k, n)].filter((d) => offsetsFit(rows, d, n));
    // solvedRows: one row for each generator, and the fitting offsets are as many as the product of their first numbers
    const S = solvedRows(rows, k, n);
    assert.ok(S.every((row, j) => row && row[j] > 0 && n % row[j] === 0 && row.slice(0, j).every((x) => x === 0)), 'one row a generator, its first number at the generator\'s place and a divisor of the count');
    assert.equal(S.reduce((a, row, j) => a * row[j], 1), fits.length, `rows ${JSON.stringify(rows)} in Z/${n}: as many fits as the rows say`);
    // turningsOf: the fits in Z/2
    const T = turningsOf(rows, k, 64), two = [...vectors(k, 2)].filter((d) => offsetsFit(rows, d, 2));
    assert.equal(T.total, two.length);
    assert.deepEqual(new Set(T.list.map((v) => v.join(''))), new Set(two.map((v) => v.join(''))));
    assert.ok(T.list[0].every((x) => x === 0));
  }
  // more than can be listed: a part of them, and it says so
  const many = turningsOf([], 9, 64);
  assert.ok(many.total === 512 && many.list.length === 64 && !many.all && many.list[0].every((x) => !x), 'of 512 the first 64 are listed, and `all` says that is not every one');
});

test('the offsets nearest to the ones asked for: as few generators changed as can be, a fixed one left alone', () => {
  const r = rnd(11);
  let moved = 0, stood = 0, none = 0;
  for (let trial = 0; trial < 500; trial++) {
    const k = 1 + Math.floor(4 * r()), n = [2, 3, 4, 6][Math.floor(4 * r())];
    const rows = Array.from({ length: Math.floor(4 * r()) }, () => Array.from({ length: k }, () => Math.floor(7 * r()) - 3));
    const d = Array.from({ length: k }, () => Math.floor(n * r()));
    const fits = [...vectors(k, n)].filter((x) => offsetsFit(rows, x, n));
    const far = (x) => x.reduce((a, v, i) => a + (v !== d[i] ? 1 : 0), 0);
    const got = offsetsNear(rows, d, n);
    assert.ok(got && offsetsFit(rows, got, n), 'nothing fixed: there is always a fit (no offsets at all is one)');
    assert.equal(far(got), Math.min(...fits.map(far)), `rows ${JSON.stringify(rows)}, asked ${d.join(',')} in Z/${n}: ${got.join(',')} changes as few as any fit does`);
    if (far(got)) moved++; else stood++;
    // one generator's offset must stand
    const fixed = Math.floor(k * r()), with1 = fits.filter((x) => x[fixed] === d[fixed]), g2 = offsetsNear(rows, d, n, fixed);
    if (!with1.length) { assert.equal(g2, null, 'where the fixed offset cannot stand at all: null'); none++; continue; }
    assert.ok(g2 && offsetsFit(rows, g2, n) && g2[fixed] === d[fixed], 'the fixed offset stands');
    assert.equal(far(g2), Math.min(...with1.map(far)), 'and as few of the others change as can be');
  }
  assert.ok(moved > 50 && stood > 50 && none > 5, `some asked for what fits, some not, some for what cannot stand (${stood}, ${moved}, ${none})`);
});

const SWEPT = ['*632', '*333', '3*3', '333', 'o', '2222', '**', '*x', '22x', '442', '*532', '2*', 'x', '*237', '2223', '*2223', '*642', 'o33', '33*23', 'o2', '4.', '*4.', '*ii', 'ii'];

test('the offsets that fit under each turning: the rows say what the checker says, which multiplies every relation out', () => {
  let tried = 0, fitted = 0, turnedFits = 0;
  for (const sig of SWEPT) {
    const { base } = baseOf(sig), sets = tcGenSets(base);
    for (let s = 0; s < sets.length; s++) {
      const k = sets[s].length, T = tcTurnings(base, s, 64);
      for (const rev of T.list) {
        const rows = tcRows(base, s, rev);
        for (const m of [2, 3, 4, 6]) {
          const total = m ** k, stride = Math.max(1, Math.floor(total / 40));
          for (let code = 0; code < total; code += stride) {
            const d = Array.from({ length: k }, (_, i) => Math.floor(code / m ** i) % m);
            const fit = offsetsFit(rows, d, m), ck = tcCheck(base, s, imagesOf(rev, d), m);
            tried++; if (fit) { fitted++; if (rev.some(Boolean)) turnedFits++; }
            assert.equal(fit, ck.ok, `${sig}, set ${s}, turnings ${rev.join('')}, offsets ${d.join('.')} of ${m}: the rows say ${fit}, the checker ${ck.ok} ${ck.bad || ''}`);
          }
        }
      }
    }
  }
  assert.ok(tried > 8000 && fitted > 1500 && turnedFits > 800, `${tried} assignments tried, ${fitted} fit, ${turnedFits} of them with time turned round`);
  tcClear();
});

test('the moment a mirror of time stands at is free: any offset for a generator that turns time round, the whole of them slid together; a mirror that keeps time\'s direction has a half of the period at the most', () => {
  let rowsSeen = 0, slid = 0;
  for (const sig of SWEPT) {
    const { base } = baseOf(sig), gens = tcGens(base, 0), k = gens.length, T = tcTurnings(base, 0, 64);
    for (const rev of T.list) {
      const rows = tcRows(base, 0, rev), any = rev.some(Boolean);
      // (a slide of every mirror of time by the same part is the choice of the moment time is counted from: no
      //  relation can see it, so every row is blind to it, exactly)
      for (const row of rows) { rowsSeen++; assert.equal(row.reduce((a, x, i) => a + (rev[i] ? x : 0), 0), 0, `${sig}, turnings ${rev.join('')}: the row ${row.join(',')} does not see a slide of all that turn time round`); }
      for (const m of [2, 3, 4, 5, 6, 7, 8, 12]) {
        for (let i = 0; i < k; i++) {
          const open = offsetsOpen(rows, k, m, i);
          if (rev[i]) assert.equal(open.length, m, `${sig}, turnings ${rev.join('')}, the period in ${m}: generator ${i} turns time round and can have any of the ${m} offsets`);
          else if (gens[i].what.type === 'mirror') assert.ok(open.every((x) => x === 0 || 2 * x === m), `${sig}, turnings ${rev.join('')}, the period in ${m}: a mirror that keeps time's direction has no offset but a half (${open.join(',')})`);
        }
        if (!any) continue;
        // a fit with one mirror of time at each of its offsets, by the solver, is a fit by the checker; and slid, still
        const i0 = rev.indexOf(1);
        for (let x = 0; x < m; x++) {
          const want = new Array(k).fill(0); want[i0] = x;
          const d = offsetsNear(rows, want, m, i0);
          assert.ok(d && d[i0] === x && tcCheck(base, 0, imagesOf(rev, d), m).ok, `${sig}: ${d && textOf(rev, d, m)} fits`);
          const c = 1 + (x % (m - 1 || 1)), moved = d.map((t, i) => (rev[i] ? (t + c) % m : t));
          assert.ok(tcCheck(base, 0, imagesOf(rev, moved), m).ok, `${sig}: and slid by ${c}, ${textOf(rev, moved, m)} fits`);
          slid++;
        }
      }
    }
  }
  assert.ok(rowsSeen > 100 && slid > 1000, `${rowsSeen} rows, ${slid} slides`);
  tcClear();
});

/** In how many ways halves of the period can be given to the generators of a closed surface: by its own presentation, and by the rows `rows` for `k` generators. */
function halvesOf({ orders, handles = 0, cross = 0, mirrors = [] }) {
  // (a cone of even order may have a half, and so may the sides of a mirror between two even corners, one for them all; what goes round a mirror, a handle, a cross-cap; and all of them together come back)
  const even = orders.filter((p) => p % 2 === 0).length, sides = mirrors.reduce((n, cs) => n + Math.max(1, cs.filter((c) => c % 2 === 0).length), 0);
  return 2 ** (2 * handles + cross + mirrors.length + even + sides - (mirrors.length || even ? 1 : 0));
}
function halvesBy(rows, k) {
  const list = rows.map((r) => r.reduce((n, x, i) => (x % 2 ? n ^ (1n << BigInt(i)) : n), 0n)); let rank = 0;
  for (let i = 0; i < k; i++) { const j = list.findIndex((x, l) => l >= rank && (x >> BigInt(i)) & 1n); if (j < 0) continue; [list[rank], list[j]] = [list[j], list[rank]]; for (let l = 0; l < list.length; l++) if (l !== rank && (list[l] >> BigInt(i)) & 1n) list[l] ^= list[rank]; rank++; }
  return 2 ** (k - rank);
}
// Since the piece of a large surface is whole (Fri 25 Dec 2026, Hub #570) a ring with corners on both its edges has mirrors 9 to 14 away among its generators, and corners 5 to 7 away
// between them. The relations of those were missed: the chart of the corners ended 4 away, and a product of ten far mirrors had no digits left. So the card gave such a mirror a half of its own.
test('halves of the period go to the generators of a closed surface in as many ways as its group has, however far out the corners of its piece stand', () => {
  const at = (sig, id, len) => { const s = baseOf(sig); if (!id) return s; setLen(s.m, id, len); const base = baseFluidDomain(s.m); return { m: s.m, base, grp: tcGroup(base) }; };
  for (const [sig, id, len] of [['*25*45'], ['*44*45'], ['*222*45'], ['*234*25'], ['*234*45'], ['*234*234'], ['*345*45'], ['*2222*45'], ['*2222*234'], ['*22*45', '1', 0.8], ['*24*45', '1', 4.2], ['*45*55', '3', 1.3],
    ['*23*45'], ['22*22'], ['2*345'], ['*2345'], ['o*22'], ['23*x'], ['oooo2'], ['ooooooo'], ['oooooo2'], ['oooooo22'], ['xxxxxxxxxxxxx'], ['**********'],
    // (and since Tue 29 Dec 2026, tc-walls.js, those whose farthest mirror had no word, and spheres with many cone points of one order)
    ['*234*333'], ['*333*345'], ['*2222*345'], ['*345*345'], ['*345*444'], ['*2345*2345'], ['*4243*8348'], ['33333333'], ['222222222'], ['333333333'], ['2222222222222'], ['3333333333333'], ['ooooooooo']]) {
    const { m, base, grp } = at(sig, id, len), k = grp.std.length;
    assert.equal(halvesBy(tcRows(base, 0), k), halvesOf(sigOf(m)), `${sig}${id ? ` with cut ${id} at ${len}` : ''}, ${k} generators`);
  }
});

test('the relations read off the piece (Poincaré): each multiplies out to nothing, and they hold what a ball of the group misses', () => {
  for (const sig of [...SWEPT, 'oo', '3333', '632', '22*', 'xx', '*442', '237', '332']) {
    const { base, grp } = baseOf(sig), R = tcRelations(base);
    assert.ok(R.words.length > 0, `${sig}: some relations`);
    for (const w of R.words) {
      let G = I3.slice();
      for (const [g, e] of w) G = mul3(G, e > 0 ? grp.std[g].M : invIso(grp.kind, grp.std[g].M));
      const off = Math.max(...G.map((x, i) => Math.abs(x - I3[i])));
      assert.ok(off <= 0.05 * Math.max(1, grp.scale), `${sig}: the word ${JSON.stringify(w)} is a relation (off by ${off.toExponential(2)})`);
    }
    if (sig !== 'x') assert.ok(R.whole, `${sig}: every wall of the piece has its word, and no corner was missed`);
    // the rows hold every one of them
    const k = grp.std.length, rows = tcRows(base, 0);
    for (const n of [2, 3, 4, 6]) for (const d of [...vectors(k, n)].slice(0, 300)) {
      if (!offsetsFit(rows, d, n)) continue;
      for (const w of R.words) assert.ok(valIsId(valueOfWord(w, imagesOf(d.map(() => 0), d), n)), `${sig}: offsets ${d.join('.')} of ${n} that fit the rows keep every relation of the piece`);
    }
  }
  // 33∗23: a half of the period for one mirror alone. A ball of 6000 elements does not reach round the relation of
  // eighteen letters that forbids it; the rows of that ball alone let it through.
  {
    const { base, grp } = baseOf('33*23'), gens = tcGens(base, 0), k = gens.length;
    assert.deepEqual(gens.map((g) => g.what.type), ['mirror', 'mirror', 'turn', 'turn']);
    const d = [1, 0, 0, 0];
    const ball = cayleyBall(grp.kind, grp.p0, grp.std.map((g) => g.M), { maxDepth: 9, maxCount: 6000, reach: grp.reach, scale: grp.scale });
    assert.ok(offsetsFit(relationLattice(ball), d, 2), 'the ball\'s own rows take a half for the first mirror alone');
    assert.equal(offsetsFit(tcRows(base, 0), d, 2), false, 'the rows, with the piece\'s relations in them, do not');
    const ck = tcCheck(base, 0, imagesOf([0, 0, 0, 0], d), 2);
    assert.ok(!ck.ok && /would not come back to where it began/.test(ck.bad), `and the checker says which relation fails (${ck.bad})`);
    assert.ok(tcCheck(base, 0, imagesOf([0, 0, 0, 0], [1, 1, 0, 0]), 2).ok, 'both mirrors together may have it');
    assert.deepEqual(tcTurnings(base, 0).list.map((v) => v.join('')), ['0000', '1100'], 'and so the two mirrors turn time round together or not at all');
    assert.ok(Math.max(...tcRelations(base).words.map((w) => w.length)) >= 18, 'the long relation is among the piece\'s');
  }
  // o33, a torus with two cone points: where a slide turns time round, the relation of fifteen letters that the
  // handle's slides and the turn make between them holds the other slide's offset, and the checker's ball (5000
  // elements, eight letters deep) does not reach round it
  {
    const { base, grp } = baseOf('o33'), gens = tcGens(base, 0);
    assert.deepEqual(gens.map((g) => g.what.type), ['turn', 'slide', 'slide']);
    const small = cayleyBall(grp.kind, grp.p0, grp.std.map((g) => g.M), { maxDepth: 8, maxCount: 5000, reach: grp.reach, scale: grp.scale });
    const rev = [0, 1, 0], d = [0, 0, 1], im = imagesOf(rev, d);
    assert.ok(mapBall(small, im, 4).ok, 'that ball alone takes a quarter of the period for the slide that keeps time\'s direction');
    assert.equal(tcCheck(base, 0, im, 4).ok, false, 'the checker, with the piece\'s relations, does not');
    assert.equal(offsetsFit(tcRows(base, 0, rev), d, 4), false, 'nor do the rows');
    assert.ok(tcRelations(base).words.some((w) => w.length === 15), 'the relation of fifteen letters is among the piece\'s');
    let wrong = 0, all = 0;
    for (const turn of [[0, 1, 0], [0, 0, 1], [0, 1, 1]]) for (const m of [2, 3, 4, 6]) for (const x of vectors(3, m)) {
      const fit = offsetsFit(tcRows(base, 0, turn), x, m), ck = tcCheck(base, 0, imagesOf(turn, x), m).ok;
      assert.equal(fit, ck, `o33, turnings ${turn.join('')}, offsets ${x.join('.')} of ${m}`);
      all++; if (mapBall(small, imagesOf(turn, x), m).ok !== ck) wrong++;
    }
    assert.ok(wrong > 0, `of ${all} assignments under a turning the ball alone was wrong about ${wrong}`);
  }
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the store and the address

test('the address keeps it: an r before the offset of a generator that turns time round', () => {
  const a = tcParse('t4.1.r2.0');
  assert.deepEqual([a.m, a.time, a.rev], [4, [1, 2, 0], [0, 1, 0]]);
  assert.equal(tcText({ ...a, sig: 'x' }), 't4.1.r2.0', 'and reads back as it was written');
  assert.deepEqual(tcImages(a, 3), [{ p: [0], t: 1 }, { p: [0], t: 2, r: 1 }, { p: [0], t: 0 }]);
  const b = tcParse('t2.r0.0.0');
  assert.deepEqual([b.m, b.time, b.rev], [2, [0, 0, 0], [1, 0, 0]], 'r0: time turned round with no offset');
  assert.equal(tcText({ ...b, sig: 'x' }), 't2.r0.0.0');
  assert.ok(!tcIsPlain(b) && tcTurns(b), 'a turning alone is an assignment');
  // every text the card can make round-trips, with colours and a smaller set of generators too
  for (const text of ['t2.r0.r0.r0', 't3.r1.r2.r0', 't12.r11.0.r5', 'c2.0.1.0_t2.r0.r0.r0', 'g1_c2.1.0_t4.r1.2', 'p3.021.102.012_t6.r5.0.r1', 't2.1.0', 'c3.1.2']) {
    const p = tcParse(text);
    assert.ok(p, `${text} reads`);
    assert.equal(tcText({ ...p, sig: 'x' }), text, `${text} is written as it was read`);
  }
  // with nothing turned the fields are as they always were
  assert.deepEqual(tcParse('t2.1.0').rev, []);
  assert.deepEqual(tcImages(tcParse('t2.1.0'), 2), [{ p: [0], t: 1 }, { p: [0], t: 0 }], 'no `r` on a value that turns nothing');
  // only letters, digits, dots and underscores: the address reader and the collector's record take no others
  assert.match(tcText({ ...tcParse('g1_c2.1.0_t4.r1.2'), sig: 'x' }), /^[A-Za-z0-9._]+$/);
  // the store: while any generator turns time round the period is cut in two at the least
  tcClear();
  tcSet({ sig: 'E|*333', m: 1, time: [0, 0, 0], rev: [1, 1, 1] });
  assert.equal(tcGet().m, 2, 'a turning with the period uncut: cut in two');
  assert.equal(tcText(), 't2.r0.r0.r0');
  assert.equal(tcEffective(tcGet()).m, 2, 'and what the pictures are given keeps the timing: "is there a timing" stays the one question, m > 1');
  tcSet({ rev: [] });
  assert.equal(tcText(), '', 'the turnings taken away, nothing is on');
  // the key in the bar: a turning alone is something on, and is said in two words
  tcSet({ sig: 'E|*333', n: 1, m: 2, time: [0, 0, 0], rev: [1, 1, 1] });
  assert.equal(tcSummary(), 'time reversal');
  tcSet({ m: 3, time: [1, 2, 0] });
  assert.equal(tcSummary(), 'period ÷ 3 · time reversal');
  assert.equal(tcSummary(tcGet(), false), '', 'a print that stands still has neither');
  assert.equal(tcKeyOff(makeModel('*333'), null, { a: tcGet() }), '', 'the key is not gray while a turning is on');
  tcClear();
  // the mark of the way time runs: one drawing, turned
  assert.match(timeDirSvg(false), /^<svg class="tc-dirmark"[^>]*aria-hidden="true"/);
  assert.notEqual(timeDirSvg(true), timeDirSvg(false));
});

test('an assignment that turns time round is planned: its values, its index, and what is wrong with one that does not fit', () => {
  const plan = (sig, text) => {
    const m = makeModel(sig);
    tcClear();
    tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const base = baseFluidDomain(m), p = tcPlanOn(m, base);
    return { p, problem: tcInfo().problem };
  };
  for (const [sig, text, index] of [
    ['*333', 't2.r0.r0.r0', 2], ['*333', 't3.r1.r2.r0', 6], ['*632', 't2.r0.r0.r0', 2], ['*632', 't2.0.r0.0', 2], ['*632', 't2.1.r0.1', 4], ['*632', 't6.r2.r3.r0', 12],
    ['*442', 't4.r1.r0.r0', 8], ['*642', 't4.r1.0.r2', 8], ['3*3', 't2.r0.0', 2], ['3*3', 't3.r0.1', 6], ['o', 't2.r0.0', 2], ['o', 't4.r0.2', 4], ['2222', 't2.r0.0.r1', 4],
    ['*532', 't2.r0.r0.r0', 2], ['*237', 't2.r1.r1.r1', 2], ['2223', 't2.0.r0.r0', 2], ['2223', 't6.2.r1.r0', 12], ['x', 't2.r0', 2], ['4.', 't4.r1', 2], ['*ii', 't2.r0.0', 2], ['*ii', 't4.r1.r0', 8],
  ]) {
    const { p, problem } = plan(sig, text);
    assert.ok(p && p.tc, `${sig} ${text}: planned (${problem})`);
    const tc = p.tc;
    assert.equal(tc.N, index, `${sig} ${text}: ${index} kinds of copy`);
    assert.equal(tc.turns, true, `${sig} ${text}: some copy runs backwards`);
    assert.equal(tc.vals.filter((v) => v.r).length, index / 2, `${sig} ${text}: half of the values turn time round`);
    assert.ok(!tc.vals[0].r && tc.vals[0].t === 0, 'the home copy\'s value is the one that changes nothing');
    assert.ok(tc.m >= 2, 'and the period is cut');
    // the tables are those of the values' own product
    for (let x = 0; x < tc.N; x++) {
      assert.equal(tc.mul[x * tc.N + tc.inv[x]], 0, 'a value and its inverse');
      for (let y = 0; y < tc.N; y++) assert.equal(valKey(tc.vals[tc.mul[x * tc.N + y]]), valKey(valMul(tc.vals[x], tc.vals[y], tc.m)));
    }
  }
  // no turnings: `turns` is false, and nothing else of the plan has changed its shape
  assert.equal(plan('*632', 't2.1.0.1').p.tc.turns, false);
  // turnings that are no map of the group: that is what is said, whatever the offsets
  const bad = plan('*632', 't2.r1.0.0');
  assert.ok(!bad.p, 'on ∗632 the first mirror cannot turn time round alone');
  assert.match(bad.problem, /^This time reversal does not fit the group: .* would not come back to where it began\.$/);
  // turnings that fit, with offsets that do not: the offsets are what is wrong
  for (const [sig, text] of [['*632', 't2.0.r0.1'], ['*632', 't4.r1.r0.r3'], ['*442', 't4.r1.r2.r3'], ['o', 't3.r1.2'], ['*532', 't2.r1.r0.r1']]) {
    const off = plan(sig, text);
    assert.ok(!off.p, `${sig} ${text} does not fit`);
    assert.match(off.problem, /^These offsets do not fit the group: .* would not come back to where it began\.$/, `${sig} ${text}: ${off.problem}`);
  }
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the Clocks: the law, exactly

/** Assignments that turn time round on a surface: a few written out, and for each turning one with offsets found by the solver. */
function reversedCases(sig, { most = 3, counts = [2, 3, 4] } = {}) {
  const { base } = baseOf(sig), out = [];
  const T = tcTurnings(base, 0, 64), k = tcGens(base, 0).length;
  for (const rev of T.list.filter((v) => v.some(Boolean)).slice(0, most)) {
    for (const m of counts) {
      const want = Array.from({ length: k }, (_, i) => (2 * i + 1) % m), d = offsetsNear(tcRows(base, 0, rev), want, m);
      assert.ok(d, `${sig}: some offsets fit the turnings ${rev.join('')} in ${m} parts`);
      out.push(textOf(rev, d, m));
    }
  }
  return [...new Set(out)];
}

test('THE LAW with time turned round, in the Clocks: at g x, at the time ±t + τ(g) T / m, the print shows what it shows at x at t', () => {
  const cases = [
    ['*333', 't2.r0.r0.r0'], ['*333', 't3.r1.r2.r0'], ['*632', 't6.r2.r3.r0'], ['*632', 't2.1.r0.1'], ['*632', 'c2.0.1.0_t2.r0.r0.r0'], ['*642', 't4.r1.0.r2'], ['3*3', 't2.r0.0'], ['3*3', 't3.r0.1'],
    ['o', 't4.r0.2'], ['*532', 't2.r1.r1.r1'], ['x', 't2.r0'], ['4.', 't4.r1'], ['*4.', 't2.r1.0'], ['2*', 't2.r0.1'], ['*ii', 't4.r1.r0'], ['ii', 't2.r1'],
  ];
  for (const sig of ['*632', '*442', '2222', '**', '*x', '22x', '442', 'o', '*2223', '2223', '*237', 'o2', '*532']) for (const text of reversedCases(sig, { most: 2, counts: [2, 3] })) cases.push([sig, text]);
  let turnedGens = 0, keptGens = 0;
  for (const [sig, text] of cases) {
    const { base, set, tc } = layClocks(sig, text), kind = set.kind, a = tcGet();
    const gens = tcGens(base, a.set), images = tcImages(a, gens.length), T = CLOCK_PERIOD;
    assert.equal(T, TC_PERIOD);
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < (kind === 'E' ? 1.6 * set.scale : kind === 'H' ? 2.2 : 4);
    const copies = clockCopies(set, near, null, 60), places = [];
    for (const c of copies.slice(0, 16)) for (const [u, v] of [[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55]]) {
      const [w] = set.lay([[u, v]]);
      places.push(fixOf(kind)(apply3(c.M, w)));
    }
    const times = [0.4, 1.7, 3.3, 4.9, -2.2];
    let looked = 0, onScroll = 0, full = 0;
    gens.forEach((g, i) => {
      const im = images[i], then = (t) => (im.r ? -t : t) + (im.t * T) / tc.m;
      if (im.r) turnedGens++; else keptGens++;
      for (const x of places) for (const t of times) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), then(t));
        assert.equal(there.inside, here.inside, `${sig} ${text}, generator ${i}: on a scroll there as here`);
        assert.equal(there.full, here.full, `${sig} ${text}, generator ${i} (${im.r ? 'time turned round, ' : ''}${im.t}/${tc.m}): full there, at that time, as here`);
        assert.equal(there.colour, tc.n > 1 ? im.p[here.colour] : 0, `${sig} ${text}, generator ${i}: the colour it carries ${here.colour} to`);
        looked++; if (here.inside) onScroll++; if (here.full) full++;
      }
      // a generator that turns time round does NOT have the law of one that keeps it, with the same offset
      if (im.r) {
        let differ = 0;
        for (const x of places) for (const t of times) {
          const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t + (im.t * T) / tc.m);
          if (here.inside && there.full !== here.full) differ++;
        }
        assert.ok(differ > 0, `${sig} ${text}, generator ${i}: read forwards, its two sides differ`);
      }
    });
    assert.ok(looked >= 50 && onScroll > 0.3 * looked && full > 0.08 * looked && full < 0.9 * onScroll, `${sig} ${text}: ${looked} looks, ${onScroll} on a scroll, ${full} of them full`);
    // every copy of a value that turns time round runs its round backwards: its part of the period falls as time goes
    for (let v = 0; v < set.N; v++) {
      const d = wrapD(clockPhase(set, v, 1.001) - clockPhase(set, v, 1));
      assert.equal(d < 0, clockBack(set, v), `${sig} ${text}: the copies of the value ${v} run ${clockBack(set, v) ? 'backwards' : 'on'}`);
      assert.equal(clockBack(set, v), !!tc.vals[v].r);
    }
  }
  assert.ok(turnedGens > 60 && keptGens > 20, `${turnedGens} generators that turn time round and ${keptGens} that keep it were looked at`);
  tcClear();
});

test('a copy that runs backwards under an open shutter: what the band showed in the moments before now, which were later parts of its round', () => {
  // (the exposure as a count of moments: the share of them at which the place s of the band was full)
  const brute = (ph, dPhi, s, n = 4000) => {
    let hit = 0;
    for (let i = 0; i < n; i++) { const [a, b] = fillSpan(ph + ((i + 0.5) / n) * dPhi); if (b - a > 1e-9 && s >= a && s <= b) hit++; }
    return hit / n;
  };
  const alphaOf = (sw, s) => {
    for (const [a, b] of sw.solids) if (s >= a && s <= b) return 1;
    for (const sl of sw.slices) if (s >= sl.s0 && s <= sl.s1) return sl.a;
    return 0;
  };
  for (const [ph, dPhi] of [[0.2, 0.03], [0.48, 0.05], [0.7, 0.02], [0.97, 0.06], [0.01, 0.04], [0.5, 0.01], [0.33, 0.12]]) {
    const sw = fillSweepBack(ph, dPhi, 0, 24);
    for (const sl of sw.slices) {
      const mid = 0.5 * (sl.s0 + sl.s1);
      assert.ok(Math.abs(sl.a - brute(ph, dPhi, mid)) < 0.03, `at the part ${ph}, open for ${dPhi}: the band at ${mid.toFixed(3)} was full ${brute(ph, dPhi, mid).toFixed(3)} of the time (${sl.a.toFixed(3)})`);
    }
    for (const [a, b] of sw.solids) for (const s of [a + 0.02 * (b - a), 0.5 * (a + b), b - 0.02 * (b - a)]) assert.ok(brute(ph, dPhi, s) > 0.97, `what is drawn solid at ${s.toFixed(3)} was full all the while`);
    for (let i = 0; i <= 40; i++) { const s = (i + 0.5) / 41; assert.ok(Math.abs(alphaOf(sw, s) - brute(ph, dPhi, s)) < 0.08, `ph ${ph}, open ${dPhi}, at ${s.toFixed(3)}: ${alphaOf(sw, s).toFixed(3)} against ${brute(ph, dPhi, s).toFixed(3)}`); }
    // with a soft end too it is the profile of a copy that runs on from the part 1 − ph, end for end
    for (const soft of [0, 0.6]) {
      const b = fillSweepBack(ph, dPhi, soft, 12), f = fillSweep(1 - ph, dPhi, soft, 12);
      assert.ok(Math.abs(b.part - f.part) < 1e-12);
      assert.deepEqual(b.solids.map(([x, y]) => [+(1 - y).toFixed(9), +(1 - x).toFixed(9)]).reverse(), f.solids.map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)]));
      assert.equal(b.slices.length, f.slices.length);
      b.slices.forEach((sl, i) => assert.ok(Math.abs(sl.s0 - (1 - f.slices[i].s1)) < 1e-12 && sl.a === f.slices[i].a && sl.dir === -f.slices[i].dir));
    }
  }
  // and it is not the profile of a copy that runs on
  const on = fillSweep(0.2, 0.03, 0, 12), back = fillSweepBack(0.2, 0.03, 0, 12);
  assert.notDeepEqual(on.solids, back.solids, 'a copy running on has left the stretch behind its front full; one running backwards has not reached it');
  // the page draws by it: a class for each offset and each direction, and the painter is told which way
  const view = read('src/clocks-paint.js'), ball = read('src/clocks-ball-gl.js');
  assert.match(view, /\(back \? fillSweepBack : fillSweep\)\(ph, expo\.dPhi, expo\.soft, expo\.nSlices\)/);
  assert.match(view, /2 \* flowOf\(set\)\[v\]\.t\) \+ \(back \? 1 : 0\)/, 'copies of one offset that run opposite ways are two classes');
  assert.match(ball, /k4\.y > 0\.5 \? -uDPhi : uDPhi/, 'the globe\'s painter is given the direction');
});

// ---------------------------------------------------------------------------------------------------------------
// the Jets: the law in what drives the fluid

/** The surface with the assignment on, as the Jets have it: the fluid's piece, its jets, the generators and their values. */
function layJets(sig, text) {
  const m = makeModel(sig);
  tcClear();
  const base = buildFluidDomain(m);
  const a = tcParse(text);
  tcSet({ ...a, sig: tcSigOf(m) });
  const d = buildFluidDomain(m), gens = tcGens(base, a.set);
  assert.ok(d && d.tc, `${sig} ${text}: the fluid's piece is made (${tcInfo().problem})`);
  return { m, base, d, js: buildJets(m, d), gens, images: tcImages(a, gens.length), a };
}
function placeOf(d, j) {
  if (d.kind === 'H') return j.q;
  if (d.kind === 'S') return j.p;
  return [j.uv[0] * d.e1[0] + j.uv[1] * d.e2[0], j.uv[0] * d.e1[1] + j.uv[1] * d.e2[1], 1];
}
function samePlace(d, a, b) {
  if (d.kind === 'H') {
    const fa = foldPoint(d, a).q, fb = foldPoint(d, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) < 1e-6 * (1 + fa[2]);
  }
  if (d.kind === 'S') {
    const fa = foldSpherePoint(d, a).q, fb = foldSpherePoint(d, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1], fa[2] - fb[2]) < 1e-7;
  }
  const uv = (p) => [d.inv[0] * p[0] + d.inv[1] * p[1], d.inv[2] * p[0] + d.inv[3] * p[1]];
  const ua = uv(a), ub = uv(b);
  return d.syms.some((s) => {
    const du = wrapD(s.M[0] * ua[0] + s.M[1] * ua[1] + s.t[0] - ub[0]), dv = wrapD(s.M[2] * ua[0] + s.M[3] * ua[1] + s.t[1] - ub[1]);
    return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-7;
  });
}
/** A jet's packet as its own nozzle has it: how hard it pushes along its aim and across it, its ink and its width. */
function ownPush(kind, j, pk) {
  const solve = (a, l, v) => { const det = a[0] * l[1] - a[1] * l[0]; return [(v[0] * l[1] - v[1] * l[0]) / det, (a[0] * v[1] - a[1] * v[0]) / det]; };
  if (kind === 'E') return solve(j.ahead, j.left, pk.v);
  const c = j.copies[0], v = pk.copies[0].v;
  if (kind === 'H') return solve(c.a, c.l, v);
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  return [dot(v, c.a) / dot(c.a, c.a), dot(v, c.l) / dot(c.l, c.l)];
}

test('the Jets under a turning: every generator carries the jets into the jets, each copy at its own time and running its own way', () => {
  const was = jetLook();
  let turned = 0, backJets = 0;
  for (const look of ['glow', 'fill']) {
    setJetLook(look);
    for (const [sig, text] of [
      ['*333', 't2.r0.r0.r0'], ['*333', 't3.r1.r2.r0'], ['*632', 't2.r0.r0.r0'], ['*632', 't2.0.r0.0'], ['*632', 't2.1.r0.1'], ['*632', 't6.r2.r3.r0'], ['3*3', 't2.r0.0'], ['3*3', 't3.r0.1'],
      ['o', 't2.r0.0'], ['o', 't4.r0.2'], ['2222', 't2.r0.0.r1'], ['**', 't2.r1.0.0'], ['*x', 't2.r0.r1'], ['*442', 't4.r1.r0.r0'], ['*642', 't4.r1.0.r2'], ['*237', 't2.r1.r1.r1'],
      ['2223', 't2.0.r0.r0'], ['*532', 't2.r0.r0.r0'], ['2*', 't2.r0.1'], ['*632', 't2.1.0.1'],
    ]) {
      const { d, js, gens, images, a } = layJets(sig, text), kind = d.kind, tc = d.tc, T = tc.period, N = tc.N;
      assert.equal(js.jets.length % N, 0, `${sig} ${text}: whole sets of copies`);
      assert.equal(js.jets.some((j) => j.tback), tc.turns, `${sig} ${text}: ${tc.turns ? 'some jets run their round backwards' : 'no jet runs backwards'}`);
      backJets += js.jets.filter((j) => j.tback).length;
      for (const j of js.jets) assert.equal(!!j.tback, !!tc.vals[j.tcv].r !== !!j.tcr, 'a jet runs backwards where its copy\'s value turns time round');
      const dt = 1 / 60, times = [0.37, 1.9, 4.45];
      for (let g = 0; g < gens.length; g++) {
        const M = gens[g].M, im = images[g], s = im.r ? -1 : 1, then = (t) => s * t + (im.t * T) / a.m;
        if (im.r) turned++;
        const pairs = [];
        js.jets.forEach((j, ji) => {
          const at = apply3(M, placeOf(d, j));
          const hit = js.jets.map((o, oi) => [o, oi]).filter(([o]) => o.src === j.src && samePlace(d, at, placeOf(d, o)));
          assert.equal(hit.length, 1, `${sig} ${text}: generator ${gens[g].name} carries the jet ${j.name} onto one copy of its nozzle (found ${hit.length})`);
          const [o, oi] = hit[0];
          // the copy's motion of the circle is the generator's after the jet's: tc-group.js, valMul
          assert.ok(Math.abs(wrapD(o.tph - (im.t / a.m + s * j.tph))) < 1e-9, `${sig} ${text}: ${gens[g].name} gives the jet ${j.name} its part of the period (${o.tph} from ${j.tph})`);
          assert.equal(!!o.tback, !!im.r !== !!j.tback, `${sig} ${text}: ${gens[g].name} ${im.r ? 'turns the jet\'s round the other way' : 'keeps the way the jet\'s round runs'}`);
          pairs.push([ji, oi]);
        });
        // and so what drives the fluid has the law: the copy's nozzle does at ±t + τ what the nozzle does at t
        for (const t of times) {
          const here = jetPackets(js, t, dt), there = jetPackets(js, then(t), dt);
          for (const [ji, oi] of pairs) {
            const p = here[ji], q = there[oi], u = ownPush(kind, js.jets[ji], p), w = ownPush(kind, js.jets[oi], q), big = Math.hypot(u[0], u[1]);
            assert.ok(big > 0 && Math.hypot(u[0] - w[0], u[1] - w[1]) < 1e-9 * (1 + big), `${sig} ${text} (${look}), ${gens[g].name}: the jet ${js.jets[oi].name} pushes at ${then(t).toFixed(2)} s as ${js.jets[ji].name} at ${t} s (${w} against ${u})`);
            assert.ok(p.color.every((c, k) => Math.abs(c - q.color[k]) < 1e-9), `${sig} ${text} (${look}): in the same ink`);
            assert.ok(Math.abs(p.dyeRadius - q.dyeRadius) < 1e-12 && p.radius === q.radius, 'as wide');
          }
        }
        // a generator that turns time round does not have the law read forwards
        if (im.r && look === 'glow') {
          let differ = 0;
          for (const t of times) {
            const here = jetPackets(js, t, dt), there = jetPackets(js, t + (im.t * T) / a.m, dt);
            for (const [ji, oi] of pairs) { const u = ownPush(kind, js.jets[ji], here[ji]), w = ownPush(kind, js.jets[oi], there[oi]); if (Math.hypot(u[0] - w[0], u[1] - w[1]) > 1e-6 * (1 + Math.hypot(u[0], u[1]))) differ++; }
          }
          assert.ok(differ > 0, `${sig} ${text}: read forwards, the two sides of ${gens[g].name} differ`);
        }
      }
    }
  }
  setJetLook(was);
  assert.ok(turned > 40 && backJets > 100, `${turned} generators that turn time round, ${backJets} jets that run backwards`);
  // the clock itself
  for (const [tph, t] of [[0, 0.3], [0.25, 1.7], [0.5, 5.2], [2 / 3, -1.1]]) {
    const on = tcClock(6, tph, t, false), back = tcClock(6, tph, t, true);
    assert.ok(Math.abs(frac(on.ph + back.ph)) < 1e-12 || Math.abs(frac(on.ph + back.ph) - 1) < 1e-12, 'a round run backwards is at the part 1 − ph');
    assert.ok(Math.abs(on.tl + back.tl) < 1e-12, 'and its own time is that time counted the other way');
  }
  tcClear();
});

test('a site that copies reach from both ways of time: its rounds are the same read either way, and in Fill its colour does not jump', (t) => {
  const was = jetLook(), hot0 = TUNE.hot;
  t.after(() => { tcClear(); setJetLook(was); TUNE.hot = hot0; });
  const emitted = (set, well, time) => {
    const packets = jetPackets({ ...set, jets: [], wells: [well] }, time);
    assert.ok(packets.length <= 1, 'one site cannot splat twice');
    return packets[0] ? packets[0].color : undefined;
  };
  let sites = 0, lit = 0;
  for (const look of ['glow', 'fill']) {
    setJetLook(look);
    for (const [sig, text] of [['*333', 't2.r0.r0.r0'], ['*333', 't3.r1.r2.r0'], ['*632', 't2.r0.r0.r0'], ['*632', 't6.r2.r3.r0'], ['*632', 't2.1.r0.1'], ['*442', 't4.r1.r0.r0'], ['3*3', 't2.r0.0'], ['3*3', 't3.r0.1'], ['*642', 't4.r1.0.r2'], ['*532', 't2.r0.r0.r0'], ['2222', 't2.r0.0.r1']]) {
      const { d, js } = layJets(sig, text), set = js, T = d.tc.period;
      easeJets(set, 2);
      const both = set.wells.filter((w) => w.phasesBack);
      for (const w of set.wells) {
        if (w.phases) assert.ok(w.phases.every((p) => !p.tback) && w.phases.every((p, i) => !i || w.phases[i - 1].tph < p.tph), 'the arrivals that run on, in their order');
        if (w.phasesBack) assert.ok(w.phasesBack.every((p) => p.tback) && w.phasesBack.every((p, i) => !i || w.phasesBack[i - 1].tph < p.tph), 'the arrivals that run backwards, in theirs');
      }
      for (const w of both) {
        if (!w.phases) continue;
        sites++;
        // the site is a fixed point of a symmetry that turns time round, t ↦ c − t: that symmetry carries the arrivals
        // that run on onto those that run backwards
        const key = (x) => Math.round(frac(x + 1e-9) * 1e6) % 1000000;
        const fwd = new Set(w.phases.map((p) => key(p.tph)));
        const cs = w.phasesBack.map((b) => frac(b.tph + w.phases[0].tph)).filter((c) => w.phasesBack.length === w.phases.length && w.phasesBack.every((b) => fwd.has(key(c - b.tph))));
        assert.ok(cs.length > 0, `${sig} ${text}: at the site ${w.name} the arrivals that run backwards (${w.phasesBack.map((p) => p.tph)}) are those that run on (${w.phases.map((p) => p.tph)}), turned round`);
        const c = cs[0];
        for (let i = 0; i < 240; i++) {
          const s = (i + 0.37) * T / 240, a = emitted(set, w, s), b = emitted(set, w, c * T - s);
          assert.equal(!!a, !!b, `${sig} ${text} (${look}): the site gives ink at ${s.toFixed(3)} s as at its mirror moment`);
          if (a) { lit++; assert.ok(a.every((v, k) => Math.abs(v - b[k]) < 1e-6), `${sig} ${text} (${look}): and the same ink (${a} against ${b})`); }
        }
        if (look === 'fill') {
          // no jump anywhere in the round: a step of a thousandth of a second changes the colour by little
          let prev = emitted(set, w, 0), worst = 0;
          for (let i = 1; i <= 6000; i++) {
            const now = emitted(set, w, (i * T) / 6000);
            assert.ok(now && prev, 'in Fill the site gives ink all the time');
            worst = Math.max(worst, ...now.map((v, k) => Math.abs(v - prev[k])));
            prev = now;
          }
          assert.ok(worst < 0.02, `${sig} ${text}: in Fill the colour of the site ${w.name} never jumps (${worst.toFixed(4)} in a thousandth of the period)`);
        }
      }
    }
  }
  assert.ok(sites >= 8 && lit > 200, `${sites} such sites were looked at, lit ${lit} times`);
});

test('what the fluid is held to: the half of the group that keeps time\'s direction, and what the page says of the rest', () => {
  for (const [sig, text] of [['*333', 't2.r0.r0.r0'], ['*333', 't3.r1.r2.r0'], ['*632', 't6.r2.r3.r0'], ['*632', 't2.0.r0.0'], ['*632', 't2.1.r0.1'], ['*442', 't4.r1.r0.r0'], ['3*3', 't2.r0.0'], ['3*3', 't3.r0.1'], ['o', 't4.r0.2'], ['2222', 't2.r0.0.r1'], ['*642', 't4.r1.0.r2'], ['*237', 't2.r1.r1.r1'], ['*532', 't2.r0.r0.r0'], ['*632', 'c2.0.1.0_t2.r0.r0.r0']]) {
    const { d, gens, images, a } = layJets(sig, text), tc = d.tc, kind = tc.kind, m = a.m;
    const held = heldSet(kind, gens, images, m);
    assert.ok(held.every((h) => h.v && !h.v.r), `${sig} ${text}: nothing that turns time round is asked of the fluid`);
    // each is a symmetry of the surface with the value it is said to have: the copy it carries the piece's point into
    const p0 = fixOf(kind)(tc.p0);
    for (const h of held) assert.equal(valKey(tc.vals[tcLocate(tc, fixOf(kind)(apply3(h.M, p0))).vi]), valKey(h.v), `${sig} ${text}: a held symmetry has its value`);
    // and their values make every value that keeps time's direction: the whole of that half, no less
    const got = imageOf(held.map((h) => h.v), m, 400), half = tc.vals.filter((v) => !v.r);
    const keys = new Set((held.length ? got.list : [{ p: permId(tc.n), t: 0 }]).map(valKey));
    assert.deepEqual([...keys].sort(), half.map(valKey).sort(), `${sig} ${text}: the held symmetries' values are the ${half.length} that keep time's direction`);
    // the hold itself lists only what costs something, none of it a turning
    if (tc.hold) assert.ok(tc.hold.list.every((x) => Number.isInteger(x.parts ?? x.t ?? 0)) && tc.hold.list.length <= held.length, `${sig} ${text}: the hold lists held symmetries only`);
    if (half.length === 1) assert.ok(!tc.hold, `${sig} ${text}: where the half that keeps time's direction costs nothing there is nothing to hold`);
  }
  // with nothing turned they are the generators themselves, as they always were
  {
    const { d, gens, images, a } = layJets('*632', 't2.1.0.1'), held = heldSet(d.tc.kind, gens, images, a.m);
    assert.ok(held.length === gens.length && held.every((h, i) => h.M === gens[i].M && h.v === images[i]));
  }
  // The page says on the picture what its fluid does not keep. Where the engine shows the fluid of the forward copies as a film run
  // backwards in the others nothing need be said (fluid-turn-gl.js, test/tc-turn.test.js): on a ball, a strip and a rosette
  // too since Thu 24 Dec 2026, his note of Tue 22 Dec, 20:23. Offsets beside the reversal, and offsets and colours alone, are held
  // there on a ball, and since Sun 27 Dec on a strip and a rosette: "Only the sources follow the offsets. Flow feedback is
  // unavailable here." had stood on ∞∞ with two colours all through his longest view of the day before.
  const REVERSAL = 'Only the sources follow the time reversal. The fluid does not run backwards on this surface yet.';
  const FEW = 'Some jet copies could not be placed.';
  for (const [sig, text, want] of [
    ['*333', 't2.r0.r0.r0', ''], ['*442', 't4.r1.r0.r0', ''], ['*642', 't4.r1.0.r2', ''], ['432', 'c2.1.0_t2.r0.0', ''], ['*532', 't2.r0.r0.r0', ''], ['*', 't2.r0', ''], ['2*3', 't2.r0.1', ''],
    ['*∞∞', 't2.r0', ''], ['22∞', 't2.r0.0', ''], ['*4.', 't2.r0.r0', ''], ['6.', 't2.r1', ''], ['22∞', 't2.r0.1', ''], ['*4.', 't2.r0.1', ''],
    ['∞∞', 'c2.1_t2.1', ''], ['∞×', 't3.1', ''], ['∞*', 't2.0.1', ''], ['*∞∞', 't2.0.1', ''], ['22∞', 'c2.1.0', ''], ['2*∞', 't2.1.1', ''], ['*22∞', 'c2.0.0.1_t2.0.0.1', ''],
    ['*4.', 't2.0.1', ''], ['4.', 'c2.1', ''], ['6.', 't3.1', ''], ['*442', 't2.0.1.0', ''], ['332', 't3.1.2', ''],
  ]) {
    const { d } = layJets(sig, text);
    assert.equal(lawSaid(d), want, `${sig} ${text}`);
    // (sources that could not all be placed are said first of a reversal, for they do not keep it either)
    assert.equal(lawSaid(d, FEW), d.tc.turns || want === '' ? FEW : want, `${sig} ${text}, with a copy short of a jet`);
  }
  // (a piece whose walls are too many for the walk has no film yet: the sources alone; and a loop that was not found goes before all)
  const { d: far } = layJets('*642', 't4.r1.0.r2'), none = { ...far, tc: { ...far.tc, turn: null } };
  assert.equal(lawSaid(none), REVERSAL);
  assert.equal(lawSaid(none, FEW), FEW);
  assert.equal(lawSaid({ ...far, tc: { ...far.tc, holdProblem: 'No loop found.' } }, FEW), 'No loop found.');
  const loop = read('src/fluid-settings.js') + read('src/fluid-paint.js') + read('src/fluid-told.js');
  assert.match(loop, /strokeEchoes\(loop\.fluidDomain, splats, echoNow\(\)\)/, 'and the pencil\'s copies are planned by the clock of the picture they stand in: the Jets\' here');
  assert.match(loop, /\.\.\.\(j\.tback \? \{ back: true \} : null\)/, 'the page\'s account of its jets says which run backwards');
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the pencil

/** A short stroke of the pencil in the piece `d` of the surface `m`, as the hand lays it: its splats. */
function pencilStroke(m, d) {
  const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
  const K = d.kind;
  const from = K === 'S' ? { p: [0.05, 0.02, Math.sqrt(1 - 0.05 * 0.05 - 0.02 * 0.02)] } : K === 'H' ? { p: onH([0.05, 0.02]) } : { p: [0.11, 0.07, 1] };
  const to = K === 'S' ? { p: [0.16, 0.09, Math.sqrt(1 - 0.16 * 0.16 - 0.09 * 0.09)] } : K === 'H' ? { p: onH([0.17, 0.09]) } : { p: [0.31, 0.19, 1] };
  return strokeSplats(m, d, from, to, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 });
}
/** Where a splat lies, as the assignment's plan takes a point. */
const placeS = (s) => (s.kind === 'E' ? [s.src.p[0], s.src.p[1], 1] : s.kind === 'H' ? s.src.q : s.src.p);

test('the pencil under a turning: a stroke laid at t is laid again in a copy that runs backwards at τ − t, pushing the other way, and comes round there for good', () => {
  const stroke = pencilStroke;
  let backEchoes = 0, onEchoes = 0, pushes = 0, pushesBack = 0;
  for (const [sig, text] of [['3*3', 't2.r0.0'], ['3*3', 't3.r0.1'], ['*333', 't3.r1.r2.r0'], ['*632', 't6.r2.r3.r0'], ['*632', 't2.1.r0.1'], ['o', 't4.r0.2'], ['2222', 't2.r0.0.r1'], ['*642', 't4.r1.0.r2'], ['*532', 't2.r0.r0.r0'], ['*237', 't2.r1.r1.r1']]) {
    const { m, d } = layJets(sig, text), tc = d.tc, T = tc.period, sp = stroke(m, d);
    assert.ok(sp.length >= 1 && strokePeriod(tc) === T);
    // (each splat is told from the others in its copies, which take its fields over)
    sp.forEach((s, i) => { s.tag = i; });
    for (const now of [0, 0.77, 4.1, 13.6]) {
      const plan = strokeEchoes(d, sp, now);
      assert.equal(plan.length, (tc.N - 1) * sp.length, `${sig} ${text}: a copy of each splat in every other kind of copy`);
      assert.ok(plan.every((e, i) => !i || plan[i - 1].wait <= e.wait) && plan.every((e) => e.wait >= 0 && e.wait < T + 1e-9), 'soonest first, each within the period');
      for (const e of plan) {
        const s = sp[e.s.tag], here = tcLocate(tc, placeS(s)).vi;
        const rel = tc.vals[tc.mul[e.kind * tc.N + tc.inv[here]]], lag = (rel.t / tc.m) * T;
        if (rel.r) {
          backEchoes++;
          // (laid at `now`, it is due at the time τ − now, counted round the period)
          assert.ok(Math.abs(wrapD((now + e.wait - (lag - now)) / T)) < 1e-9, `${sig} ${text}: laid at ${now} s, its copy across a symmetry that turns time round is due at ${lag.toFixed(2)} − ${now} s`);
        } else {
          onEchoes++;
          assert.ok(Math.abs(e.wait - lag) < 1e-12, `${sig} ${text}: across a symmetry that keeps time's direction, after its own part of the period`);
        }
        const v0 = Math.hypot(...s.src.v), v1 = Math.hypot(...e.s.src.v);
        assert.ok(Math.abs(v0 - v1) < 1e-6 * (1 + v0), 'pushing as hard');
      }
    }
    // the push across a symmetry that turns time round is the carried one turned round: the copies of two splats, one
    // after the other along the stroke, lie along the carried line, and each pushes back along it
    if (d.kind === 'E' && sp.length >= 2) {
      const here = tcLocate(tc, placeS(sp[0])).vi;
      if (tcLocate(tc, placeS(sp[1])).vi === here) {
        const two = strokeEchoes(d, sp.slice(0, 2), 0);
        const dot = (a, b, w) => (b.src.p[0] - a.src.p[0]) * w[0] + (b.src.p[1] - a.src.p[1]) * w[1];
        const own = dot(sp[0], sp[1], sp[0].src.v);
        assert.ok(own > 0, 'a stroke pushes the way the pencil goes');
        for (let kind = 0; kind < tc.N; kind++) {
          if (kind === here) continue;
          const e0 = two.find((e) => e.kind === kind && e.s.tag === 0), e1 = two.find((e) => e.kind === kind && e.s.tag === 1);
          assert.ok(e0 && e1, `${sig} ${text}: both splats have their copy of kind ${kind}`);
          const rel = tc.vals[tc.mul[kind * tc.N + tc.inv[here]]], along = dot(e0.s, e1.s, e0.s.src.v);
          assert.ok(Math.abs(Math.abs(along) - own) < 1e-9 * (1 + own), `${sig} ${text}: carried by a symmetry of the plane (${along} against ${own})`);
          assert.equal(along < 0, !!rel.r, `${sig} ${text}: in a copy of kind ${kind} the stroke pushes ${rel.r ? 'back along' : 'along'} its carried line`);
          pushes++; if (rel.r) pushesBack++;
        }
      }
    }
    // what is put in keeps the law for good: every laying in a copy that runs backwards is at τ − t0, a whole number of periods on
    const t0 = 0.77, plan = strokeEchoes(d, sp, t0), sr = createStrokeRound({ slot0: 36 });
    const home = sp.map((s) => tcLocate(tc, placeS(s)).vi);
    sr.add(sp, plan, t0, T, 1, (rgb) => rgb);
    const laid = [], STEP = 1 / 60;
    for (let k = 1; k * STEP <= 2 * T + 0.4; k++) { const t = t0 + k * STEP; sr.feed(t, (s) => laid.push({ t, s })); }
    assert.ok(laid.length >= (tc.N - 1) * sp.length, `${sig} ${text}: the copies were laid (${laid.length})`);
    for (const { t, s } of laid) {
      const kind = tcLocate(tc, placeS(s)).vi, rel = tc.vals[tc.mul[kind * tc.N + tc.inv[home[s.tag]]]], lag = (rel.t / tc.m) * T;
      const due = rel.r ? lag - t0 : t0 + lag, off = Math.abs(wrapD((t - due) / T)) * T;
      assert.ok(off < 3 * STEP, `${sig} ${text}: a laying in a copy ${rel.r ? 'that runs backwards' : 'that runs on'} at ${t.toFixed(3)} s is ${off.toFixed(3)} s from its moment`);
    }
  }
  assert.ok(backEchoes > 30 && onEchoes > 10, `${backEchoes} copies across a turning of time and ${onEchoes} across none`);
  assert.ok(pushes > 8 && pushesBack > 4 && pushesBack < pushes, `${pushes} pushes were read off their copies, ${pushesBack} of them turned round`);
  {
    const src = read('src/fluid-domain-splats.js');
    assert.match(src, /if \(back\) s = \{ \.\.\.s, src: \{ \.\.\.s\.src, v: s\.src\.v\.map\(\(x\) => -x\) \} \};/, 'the push is the carried one, turned round');
    assert.match(src, /wait: rel\.r \? round\(lag - 2 \* \(Number\.isFinite\(now\) \? now : 0\)\) : lag/);
  }
  tcClear();
});

test('the pencil over the Clocks: a stroke\'s copy is laid when its scroll stands where the stroke\'s own stood, told by the scrolls\' own clock and by no other', () => {
  // The Clocks draw each copy's part of the period by their own time (clocks-view.js, time()). What is laid in a copy
  // has to come at that copy's own part: a stroke drawn while its scroll stood at a part of the round is laid again
  // in each other copy as that copy's scroll comes to the same part. Across a symmetry that keeps time's direction
  // that is a wait of its offset, whatever the clock says. Across one that turns time round it is the offset less
  // twice the time, so the time has to be the scrolls' own: the loop's clock for the Jets starts with the first
  // stroke, and told by it a copy came off by twice what lies between the two (found by a reading of the change).
  let back = 0, on = 0;
  for (const [sig, text] of [['*333', 't2.r0.r0.r0'], ['*333', 't4.r1.r1.r1'], ['*442', 't4.r1.r1.r1'], ['o', 't2.0.r0'], ['*642', 't4.r1.0.r2'], ['3*3', 't3.r0.1'], ['2222', 't2.r0.0.r1']]) {
    const { m, d } = layJets(sig, text), tc = d.tc, T = tc.period, set = { vals: tc.vals, m: tc.m, period: T }, sp = pencilStroke(m, d);
    assert.equal(T, CLOCK_PERIOD, `${sig} ${text}: the pencil's period is the scrolls'`);
    sp.forEach((x, i) => { x.tag = i; });
    for (const apart of [0, 1, 2.5]) {              // (the clock the plan is told by, less the scrolls' own: seconds)
      for (const tClocks of [0.7, 3.1, 11.9]) {     // (the scrolls' time as the stroke is drawn)
        for (const e of strokeEchoes(d, sp, tClocks + apart)) {
          const here = tcLocate(tc, placeS(sp[e.s.tag])).vi, rel = tc.vals[tc.mul[e.kind * tc.N + tc.inv[here]]];
          // (the stroke's own scroll as it was drawn, and the copy's as the copy of the stroke is laid)
          const off = wrapD(clockPhase(set, e.kind, tClocks + e.wait) - clockPhase(set, here, tClocks));
          // (told by a clock ahead, a copy across a turning comes twice as much too soon: its scroll, which runs the
          // other way from the stroke's own, is that much short of the part, or past it where it runs backwards)
          const want = rel.r ? (tc.vals[e.kind].r ? 2 : -2) * apart / T : 0;
          assert.ok(Math.abs(wrapD(off - want)) < 1e-9, `${sig} ${text}: drawn at ${tClocks} s by a clock ${apart} s ahead, a copy across a symmetry that ${rel.r ? 'turns time round' : 'keeps its direction'} is laid ${off.toFixed(3)} of a round off its scroll (${want.toFixed(3)})`);
          if (rel.r) back++; else on++;
        }
      }
    }
  }
  assert.ok(back > 60 && on > 20, `${back} copies across a turning of time and ${on} across none`);
  // so the loop tells the plan the scrolls' time over the Clocks, and the Jets' clock under the Jets
  const loop = read('src/fluid-paint.js');
  assert.match(loop, /const echoNow = \(\) => \{\n    if \(!isClocksOverlay\(\)\) return loop\.jetClock;\n    const view = typeof deps\.getClocksView === 'function' \? deps\.getClocksView\(\) : null;\n    const t = view && typeof view\.time === 'function' \? view\.time\(\) : NaN;\n    return Number\.isFinite\(t\) \? t : loop\.jetClock;\n  \};/);
  assert.match(loop, /plan = strokeEchoes\(loop\.fluidDomain, splats, echoNow\(\)\);/);
  assert.doesNotMatch(loop, /strokeEchoes\(loop\.fluidDomain, splats, loop\.jetClock\)/);
  // (what waits is counted from now by the Jets' clock, which the loop feeds by: only the plan's time is the picture's)
  assert.match(loop, /strokeRound\.add\(splats, plan, loop\.jetClock, strokePeriod\(tc\), stroke,/);
  assert.match(read('src/clocks-view.js'), /\n    time: \(\) => time\(\),\n/, 'the Clocks say what time their scrolls stand at');
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the Draw print

test('the Draw print under a turning: a copy that runs backwards shows the home copy\'s time counted the other way, and a cannon\'s way never closes on one', () => {
  const T = DRAW_PERIOD;
  // the time a copy shows
  for (const t of [0, 0.3, 5.9, 6.1, 100.25, -2.5]) for (const tau of [0, 0.25, 0.5, 2 / 3]) {
    assert.ok(Math.abs(copyTime(t, tau, T, false, true) + copyTime(t, tau, T, false, false)) < 1e-12, 'free: the same time, counted the other way');
    const u = copyTime(t, tau, T, true, true);
    assert.ok(u >= 0 && u < T, `in a loop the time lies within the period (${u})`);
    assert.ok(Math.abs(wrapD((u - (tau * T - t)) / T)) < 1e-9, 'and is τ − t, to whole periods');
    // a moment later a copy that runs backwards shows an earlier time
    assert.ok(copyTime(t + 0.01, tau, T, false, true) < copyTime(t, tau, T, false, true));
  }
  // how much later a copy does what the thing does
  const tc = { m: 4, vals: [{ p: [0], t: 0 }, { p: [0], t: 1 }, { p: [0], t: 3 }, { p: [0], t: 2, r: 1 }, { p: [0], t: 0, r: 1 }] };
  assert.equal(copyLag(null, 1), 0, 'no assignment: no lag');
  assert.equal(copyLag({ m: 1, vals: tc.vals }, 1), 0, 'no timing: no lag');
  assert.equal(copyLag(tc, 1, 0), 0.25);
  assert.equal(copyLag(tc, 2, 0), 0.75);
  assert.equal(copyLag(tc, 3, 0), null, 'a symmetry that turns time round: the copy is never "later"');
  assert.equal(copyLag(tc, 4, 1), null);
  assert.equal(copyLag(tc, 1, 3), 0.75, 'a thing drawn in a copy that runs backwards: a copy later by the home clock is earlier by the thing\'s');
  assert.equal(copyLag(tc, 0, 3), 0);
  // Solve: on surfaces where every way out of the piece crosses a wall that turns time round, the copies a ball can
  // come in at are those an even number of such walls away
  const cannonAt = (set, locate, P, D, opts) => foldItem(makeElement(set.kind, 'cannon', P, D, opts), set, locate);
  let solved = 0, tried = 0;
  for (const [sig, text] of [['*333', 't2.r0.r0.r0'], ['*442', 't4.r1.r0.r0'], ['2222', 't2.r0.0.r1'], ['o', 't2.r0.0'], ['o', 't4.r0.2'], ['*632', 't6.r2.r3.r0'], ['*632', 't2.1.r0.1'], ['*237', 't2.r1.r1.r1'], ['*532', 't2.r0.r0.r0'], ['3*3', 't3.r0.1']]) {
    const { set, locate, tc: plan } = layClocks(sig, text), kind = set.kind, r = rnd(text.length * 131 + sig.length);
    assert.ok(plan.turns && set.on && set.tc === plan, `${sig} ${text}: the turning is on the piece the print draws by`);
    for (let trial = 0; trial < 6; trial++) {
      const P = fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), 0.4 * (set.room || 0.3) * r()));
      const reach = kind === 'E' ? 2.5 * (set.scale || 1) : kind === 'S' ? 2.2 : 2.6;
      const el0 = cannonAt(set, locate, P, turned(kind, P, someDir(kind, P), 6.3 * r()), { n: 2, speed: reach * (0.6 + r()), life: 1 });
      tried++;
      const res = solveCannon(set, locate, el0, T);
      if (!res.ok) continue;
      solved++;
      const el = res.el, hv = el.closed.hv;
      assert.ok(!plan.vals[hv].r, `${sig} ${text}: the copy a solved cannon's ball comes in at keeps time's direction (value ${valKey(plan.vals[hv])})`);
      // its life, less that copy's lag as the cannon's own clock has it, is a whole number of the times between balls
      const lag = copyLag(plan, hv, el.hv);
      assert.ok(lag !== null);
      const whole = (el.life - lag) * el.n;
      assert.ok(Math.abs(whole - Math.round(whole)) < 1e-6, `${sig} ${text}: the ball comes in as that copy fires (${whole})`);
      // kept and folded again it is closed still: Solve and a reload read the offset the same way
      assert.ok(closedOf(set, locate, el), `${sig} ${text}: closed still when looked at again`);
      assert.ok(cannonWay(set, el, T).legs.length >= 1);
    }
  }
  assert.ok(solved >= 10, `${solved} of ${tried} cannons were solved under a turning`);
  // the view draws by it: which way each value's time runs, a frame ago on the right side
  const view = read('src/draw-paint.js');
  assert.match(view, /runs\[v\] = back \? -1 : 1;/);
  assert.match(view, /times\[v\] = copyTime\(t, tau, T, pr\.loop, back\); prev\[v\] = times\[v\] - runs\[v\] \* dt;/);
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// what else reads an assignment

test('the slides that cost nothing, and the search for colourings, take a turning for what it is', () => {
  // a slide that turns time round costs something: the lattice the flat prints wrap by leaves it out
  {
    const m = makeModel('o'), base = baseFluidDomain(m), sig = tcSigOf(m);
    const cell = (L) => Math.abs(L.e1[0] * L.e2[1] - L.e1[1] * L.e2[0]);
    const plain = computeFlatTcSublattice(base, { ...tcParse('t2.1.0'), sig }), turned = computeFlatTcSublattice(base, { ...tcParse('t2.r0.0'), sig });
    const none = computeFlatTcSublattice(base, { sig, set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [], rev: [] });
    assert.ok(plain && turned && none);
    assert.equal(none.index, 1);
    assert.equal(plain.index, 2);
    assert.equal(turned.index, 2, 'the torus whose first slide turns time round: the slides that cost nothing are one in two');
    assert.ok(Math.abs(cell(turned) - 2 * cell(none)) < 1e-9 * cell(none), 'and their cell is twice the surface\'s');
    const big = computeFlatTcSublattice(base, { ...tcParse('t4.r0.2'), sig });
    assert.equal(big.index, 4, 'with a half of the period on the other slide too: one in four');
    assert.equal(computeFlatTcSublattice(base, { ...tcParse('t3.r1.2'), sig }), null, 'offsets that do not fit under the turning: nothing');
    assert.equal(computeFlatTcSublattice(base, { ...tcParse('t2.r0.r0.r0'), sig }), null, 'offsets for other generators: nothing');
    assert.equal(computeFlatTcSublattice(base, { sig, set: 0, n: 1, generic: false, col: [], perms: [], m: 2, time: [0, 0], rev: [1, 0, 1] }), null, 'turnings for other generators: nothing');
  }
  // the search for colourings keeps a turning it is given: the image it counts has the turned values in it
  {
    const base = baseFluidDomain(makeModel('*333'));
    const run = (options) => { const s = subgroupSearch(base, 0, options); let st; do st = s.next(); while (!st.done); return st.value; };
    const plain = run({ fluid: false }), turned = run({ time: [0, 0, 0], rev: [1, 1, 1], m: 2, fluid: false });
    assert.ok(plain.list.length > 0 && turned.list.length > 0, 'colourings are found with and without the turning');
    assert.ok(turned.list.length <= plain.list.length, 'the turning doubles every image, so no more of them are within the print\'s limit');
  }
  tcClear();
});

test('a way is said by the generators\' places, and the places are the piece\'s: along a shape slider the ways, the check and the card go by the piece as it is', () => {
  // ∗3232 has one length. Its four mirrors stand in one order in the piece where the length is short and in another
  // past about 3, and a reversal fits where the two mirrors at each corner of order 3 turn together: 1100 and 0011
  // by place in the first order, 1010 and 0101 in the second. The surface's name is the same all along.
  const m = makeModel('*3232'), id = Object.keys(m.st.cuts || {})[0], sig = tcSigOf(m);
  assert.ok(id !== undefined, '∗3232 has a length to slide');
  const waysAt = (len) => { setLen(m, id, len); const base = baseFluidDomain(m); return { base, ways: tcTurnings(base, 0).list.map((r) => r.join('')).join(' ') }; };
  tcClear();
  const short = waysAt(1.92), long = waysAt(4);
  assert.equal(short.ways, '0000 1100 0011 1111');
  assert.equal(long.ways, '0000 1010 0101 1111', 'the same surface, the same name, other places');
  assert.equal(tcSigOf(m), sig);
  const planAt = (len) => { setLen(m, id, len); const base = baseFluidDomain(m); return { base, plan: tcPlanOn(m, base) }; };
  const fits = (base) => { const a = tcGet(), k = tcGens(base, a.set).length; return tcCheck(base, a.set, tcImages(a, k), a.m).ok; };

  // followed along the slider in small steps, an assignment is the same map said in the places as they come to be
  for (const [text, then] of [['t2.r0.0.r0.0', 't2.r0.r0.0.0'], ['t2.1.0.1.0', 't2.1.1.0.0'], ['t4.r1.0.r1.0', 't4.r1.r1.0.0']]) {
    tcClear();
    setLen(m, id, 4);
    tcSet({ ...tcParse(text), sig });
    let at = planAt(4);
    assert.ok(at.plan && at.plan.index >= 2, `${text} is planned where the length is 4 (${tcInfo().problem})`);
    for (let i = 1; i <= 30; i++) {
      at = planAt(4 + (1.92 - 4) * i / 30);
      assert.ok(at.plan && !tcInfo().problem, `${text}: planned at every step of the way (step ${i}: ${tcInfo().problem})`);
      assert.ok(fits(at.base), `${text}: and a map of the group there, checked on that piece (step ${i}, said as ${tcText(tcGet())})`);
    }
    assert.equal(tcText(tcGet()), then, `${text}: where the mirrors have changed places it is said by the new ones`);
  }

  // and in one jump of the slider just the same, there and back: each symmetry is known by the tiles that it leads over.
  // (Until Fri 25 Dec 2026 a jump was not followed: the words stayed as they were, and fitted no longer.)
  for (const [text, then] of [['t2.r0.0.r0.0', 't2.r0.r0.0.0'], ['t2.1.0.1.0', 't2.1.1.0.0'], ['t4.r1.0.r1.0', 't4.r1.r1.0.0']]) {
    tcClear();
    setLen(m, id, 4);
    tcSet({ ...tcParse(text), sig });
    assert.ok(planAt(4).plan, `${text} is planned where the length is 4`);
    const at = planAt(1.92);
    assert.equal(tcText(tcGet()), then, `${text}: said by the new places after one jump`);
    assert.ok(at.plan && fits(at.base) && !tcInfo().problem, `${text}: and planned there (${tcInfo().problem})`);
    assert.ok(planAt(4).plan && tcText(tcGet()) === text, `${text}: and back at 4 it is as it was given`);
  }

  // words that are given on a piece (an address, a press) stand by place there, and that piece says what they are
  // worth. (The verdict was kept by the surface's name: the first shape's word passed here, and the Clocks drew what
  // is no symmetry of the group.)
  for (const [text, word] of [['t2.r0.0.r0.0', 'This time reversal does not fit the group'], ['t2.1.0.1.0', 'These offsets do not fit the group']]) {
    tcClear();
    setLen(m, id, 4);
    tcSet({ ...tcParse(text), sig });
    assert.ok(planAt(4).plan, `${text} is planned where the length is 4`);
    tcClear();
    tcSet({ ...tcParse(text), sig });
    const at = planAt(1.92);
    assert.equal(tcText(tcGet()), text, 'given anew: the words are as they were');
    assert.equal(fits(at.base), false, 'and by place they are no map of the group on this piece');
    assert.equal(at.plan, null, `${text}: so no plan is made of them`);
    assert.ok(tcInfo().problem.startsWith(word), `${text}: and the page says why (${tcInfo().problem})`);
    // back where it was set it stands again
    assert.ok(planAt(4).plan && !tcInfo().problem, `${text}: back at 4 it is planned as before`);
  }

  // and words refused on one shape are no verdict on another: the same words, come to by following a map that fits
  tcClear();
  setLen(m, id, 1.92);
  tcSet({ ...tcParse('t2.1.0.1.0'), sig });
  assert.equal(planAt(1.92).plan, null, 'a half of the period for the first and the third mirror does not fit where the length is short');
  assert.ok(tcInfo().problem.startsWith('These offsets do not fit the group'));
  tcSet({ ...tcParse('t2.1.1.0.0'), sig });
  assert.ok(planAt(1.92).plan, 'for the first and the second it does');
  let last = null;
  for (let i = 1; i <= 30; i++) { last = planAt(1.92 + (4 - 1.92) * i / 30); assert.ok(last.plan && !tcInfo().problem, `followed to the long shape (step ${i}: ${tcInfo().problem})`); }
  assert.equal(tcText(tcGet()), 't2.1.0.1.0', 'there it is said in the very words that were refused on the short shape');
  assert.ok(last.plan && last.plan.index === 2 && fits(last.base), 'and it is planned, a map of the group');

  // the card keeps the row of reversals by the piece's relations, and the kernel its verdicts by the piece
  const ui = tcSrc(), kern = read('src/tc-kernel.js');
  assert.match(ui, /if \(turnMemo\.rows !== rows\) turnMemo = \{ rows, list: tcTurnings\(base, set\)\.list\.map\(\(r\) => r\.join\(''\)\), can: gens\.map\(\(_, i\) => offsetsOpen\(rows, k, 2, i\)\.length > 1\) \};/);
  assert.doesNotMatch(ui, /turnMemo\.key/);
  assert.match(ui, /let kept = timeMemo\.get\(v\.trows\);/);
  assert.match(kern, /const checked = new WeakMap\(\), checkedSaid = new Map\(\);/);
  assert.match(kern, /let kept = checked\.get\(grp\);\n  if \(!kept\) checked\.set\(grp, kept = new Map\(\)\);\n  let ok = kept\.get\(ck\);\n  if \(!ok && carry && !a\.set\) \{ const said = checkedSaid\.get\(ck\); if \(said && said\.ok\) ok = said; \}/);
  tcClear();
});

test('the card is wired for it: both ways of time on every generator, and what a press does', () => {
  const ui = tcSrc(), css = read('src/page.css');
  // (what stands in a row, and what a press on it puts on: test/tc-ways.test.js)
  // (a way is no chip: a chip of a generator's row is an offset on offer, which the older checks and the tools that count a
  //  row's chips go by; nor is a way of the Reversal row a chip of a permutation)
  assert.doesNotMatch(ui, /tc-chip tc-dir|tc-turn-strip|tc-turnchip|tc-grip/);
  assert.match(css, /\.tc-dir \{[^}]*min-width: 30px; min-height: 30px/, 'a way has a chip\'s look by rules of its own');
  assert.match(css, /@media \(pointer: coarse\) \{ \.tc-dir \{ min-width: 34px; min-height: 40px; \}/, 'and a finger\'s size where a finger presses it');
  assert.match(ui, /No time reversal for \$\{[^}]+\} on this surface/, 'a gray way says why');
  assert.doesNotMatch(ui, /data-act="turn" data-val="/, 'the Reversal row was removed (n-1220-090028 / n-1220-115225)');
  assert.match(ui, /tcTurnings\(/);
  assert.match(ui, /offsetsWith\(v\.rows, v\.rev, 2, gen, back\)/, 'a press takes with it the fewest generators that must follow');
  assert.match(ui, /follows?', to fit the group|'follow' : 'follows'\}, to fit the group/, 'and the card says who followed');
  assert.match(ui, /offsetsNear\(rows, cur, m\)/, 'the offsets after a change of the turnings: the nearest that fit');
  assert.match(ui, /offsets? changed to fit the symmetry/);
  assert.match(ui, /put\(\{ time: [^}]*rev: \[\] \}\)/, 'Clear on the Time tab takes the turnings off too');
  // the period's row goes by the rows of the turnings that are on
  assert.match(ui, /under this reversal/);
  // the state the page's own account gives of the card (window.orbiflow.tc().card)
  assert.match(ui, /rev: view\.pat/);
  assert.match(ui, /canTurn/);
  // room on a phone: the row of reversals scrolls on its own line, and never widens the card
  assert.doesNotMatch(css, /\.tc-turn-strip\s*\{/);
  assert.match(css, /\.tc-gen-time\s*\{[^}]*grid-template-columns/);
});
