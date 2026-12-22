#!/usr/bin/env node
// surfaces.mjs — a model written for this page: the solver at work on the app's own surfaces, with the app's own
// functions (src/model.js, src/fluid-domain.js, src/tc-kernel.js, src/tc-group.js).
//   1  how many turnings each surface has (tcTurnings), the empty one included;
//   2  ∗642 under the turning 101: the triangle solvedRows makes at m = 4 and m = 6, its fits, and what offsetsNear
//      answers when asked for 1.1.2;
//   3  a press on an offset chip (offsetsWith) against the fewest changes that hold the pressed offset (offsetsNear
//      with it fixed): on 20,000 random sets of rows, and on every turning of twelve real surfaces (seeded);
//   4  the hole the piece's relations closed: 33∗23 at t6.3.0.0.0, and o33, where a ball of the group alone (depth 8,
//      at most 5,000 elements) passed timings that do not fit;
//   5  the words tcChecker gives for a timing that does not fit.
//
//   node docs/reports/time-reversal/code/models/surfaces.mjs [--check | --write]      (about five seconds)
import { model, src, vec, int, lcg } from './lib.mjs';

const G = await src('tc-group.js');
const K = await src('tc-kernel.js');
const { makeModel } = await src('model.js');
const { baseFluidDomain } = await src('fluid-domain.js');
const { tcClear, tcParse, tcImages } = await src('tc-store.js');
const { solvedRows, offsetsNear, offsetsWith, offsetsFit, cayleyBall, mapBall, reduceWord, wordText } = G;

const show = (sig) => sig.replace(/\*/g, '∗');
const base = (sig) => { tcClear(); return baseFluidDomain(makeModel(sig)); };
function* vectors(k, n) { for (let code = 0; code < n ** k; code++) yield Array.from({ length: k }, (_, i) => Math.floor(code / n ** i) % n); }
const changed = (x, d) => x.reduce((a, v, i) => a + (v !== d[i] ? 1 : 0), 0);
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];

await model('surfaces', 'the solver on the app\'s own surfaces (a model written for this page)', (put, note) => {
  // 1. turnings, the empty one included
  {
    const sigs = ['ooo', '*2222', 'oo', '*642', '*442', '2222', '*2223', '*632', '442', 'o', '*432', '*3232', '*333', '632', '3*3',
      '33*23', '*732', '*237', '*3333', '*532', '333', '332', '532', '237'];
    const by = new Map();
    for (const sig of sigs) {
      const T = K.tcTurnings(base(sig), 0, 64);
      let label = show(sig);
      if (sig === '*3232') label += ' (at its first shape)';
      if (sig === '33*23') label += ` (${T.list.map((v) => v.join('')).join(', ')})`;
      by.set(T.total, (by.get(T.total) || []).concat(label));
    }
    [...by.entries()].sort((a, b) => b[0] - a[0]).forEach(([count, names], i) => {
      put(`turnings.${i + 1}.count`, String(count), `row ${i + 1} of the table of turnings: how many`);
      put(`turnings.${i + 1}.sigs`, names.join(', '), `row ${i + 1}: the surfaces with that many turnings`);
    });
  }
  // 2. ∗642 under 101
  {
    const rows = K.tcRows(base('*642'), 0, [1, 0, 1]);
    const S4 = solvedRows(rows, 3, 4), S6 = solvedRows(rows, 3, 6);
    const diag = S4.every((r, j) => r.every((x, i) => i === j || x === 0));
    put('triangle.m4', diag ? S4.map((r, j) => r[j]).join(', ') : S4.map(vec).join(', '), '∗642 under 101 at m = 4: the triangle S that solvedRows makes, a diagonal (its entries)');
    put('triangle.m4.fits', String(S4.reduce((a, r, j) => a * r[j], 1)), 'its fits, the product of the diagonal');
    put('triangle.m6', S6.map(vec).join(', '), 'the same at m = 6: the rows of S');
    put('triangle.m6.fits', String(S6.reduce((a, r, j) => a * r[j], 1)), 'its fits');
    const fits = [...vectors(3, 6)].filter((d) => offsetsFit(rows, d, 6));
    const described = fits.length === 24 && fits.every(([a, b, c]) => (b === 0 || b === 3) && (a === c || a === (c + 3) % 6));
    note(`at m = 6 every fit has b in {0, 3} and a in {c, c + 3}, c any: ${described ? 'yes' : 'NO'}, ${fits.length} fits counted one by one`);
    if (!described) throw new Error('the fits at m = 6 are not as the page describes them');
    const asked = [1, 1, 2], got = offsetsNear(rows, asked, 6), least = Math.min(...fits.map((d) => changed(d, asked)));
    put('near.answer', got.join('.'), 'asked for 1.1.2 under 101 at m = 6, offsetsNear answers');
    put('near.changes', WORDS[changed(got, asked)], 'how many offsets that answer changes');
    put('near.least', WORDS[least], 'the fewest any fit changes, counted over every fit');
  }
  // 3. offsetsWith against the fewest changes holding the pressed offset
  {
    const rnd = lcg(12345);
    let presses = 0, worse = 0, none = 0;
    for (let trial = 0; trial < 20000; trial++) {
      const k = 3 + Math.floor(4 * rnd()), n = [2, 3, 4, 6, 8, 12][Math.floor(6 * rnd())];
      const rows = Array.from({ length: 1 + Math.floor(4 * rnd()) }, () => Array.from({ length: k }, () => Math.floor(7 * rnd()) - 3));
      const cur = offsetsNear(rows, Array.from({ length: k }, () => Math.floor(n * rnd())), n);
      if (!cur) continue;
      const i = Math.floor(k * rnd()), v = Math.floor(n * rnd());
      const w = offsetsWith(rows, cur, n, i, v), asked = cur.slice();
      asked[i] = v;
      const nr = offsetsNear(rows, asked, n, i);
      presses++;
      if (!!w !== !!nr) { none++; continue; }
      if (w && changed(w, asked) > changed(nr, asked)) worse++;
    }
    put('with.random', `${int(worse)} of ${int(presses)}`, 'random rows (seeded): presses where offsetsWith changed more offsets than the fewest that hold the pressed one');
    note(`presses where one found a fit and the other none: ${none}`);
  }
  {
    const rnd = lcg(777);
    let presses = 0, worse = 0;
    const sigs = ['*2222', '*2223', 'oo', '*3333', '2222', '22*', '**', '*22222', '22222', '2*22', '33*23', 'o33'];
    for (const sig of sigs) {
      const b = base(sig), k = K.tcGens(b, 0).length;
      for (const rev of K.tcTurnings(b, 0, 64).list) {
        const rows = K.tcRows(b, 0, rev.some(Boolean) ? rev : null);
        for (const m of [4, 6, 12]) for (let start = 0; start < 2; start++) {
          const cur = offsetsNear(rows, Array.from({ length: k }, () => Math.floor(m * rnd())), m);
          for (let i = 0; i < k; i++) for (let v = 0; v < m; v++) {
            const w = offsetsWith(rows, cur, m, i, v);
            if (!w) continue;
            const asked = cur.slice();
            asked[i] = v;
            presses++;
            if (changed(w, asked) > changed(offsetsNear(rows, asked, m, i), asked)) worse++;
          }
        }
      }
    }
    note(`the real surfaces: ${sigs.map(show).join(' ')}; every turning, m = 4, 6 and 12, two seeded starts each, every chip`);
    put('with.real', `${int(worse)} of ${int(presses)}`, 'the same on the real surfaces\' twisted rows: presses where offsetsWith changed more than the fewest');
  }
  // 4. the hole: 33∗23 and o33
  {
    const b = base('33*23'), grp = K.tcGroup(b), k = K.tcGens(b, 0).length, a = tcParse('t6.3.0.0.0'), im = tcImages(a, k);
    const ball = cayleyBall(grp.kind, grp.p0, grp.std.map((g) => g.M), { maxDepth: 9, maxCount: 6000, reach: grp.reach, scale: grp.scale });
    const ballFits = offsetsFit(G.relationLattice(ball), a.time, 6), rowsFit = offsetsFit(K.tcRows(b, 0), a.time, 6);
    note(`33∗23 at t6.3.0.0.0: the rows of a ball of ${ball.list.length} elements say ${ballFits ? 'it fits' : 'it does not fit'}; tcRows, with the piece's relations, say ${rowsFit ? 'it fits' : 'it does not'}`);
    const word = [];
    for (let i = 0; i < 3; i++) word.push([2, 1], [3, 1], [0, 1], [3, -1], [2, -1], [1, 1]);
    const v = K.valueOfWord(word, im, 6);
    const inPiece = K.tcRelations(b).words.some((w) => wordText(reduceWord(w)) === wordText(reduceWord(word)));
    note(`(c d a d⁻¹ c⁻¹ b)³ is one of the piece's relations (tcRelations): ${inPiece ? 'yes' : 'NO'}`);
    put('hole.letters', String(word.length), '33∗23\'s relation (c d a d⁻¹ c⁻¹ b)³: its letters');
    put('hole.late', `${v.t} of 6`, 'what it comes back at under t6.3.0.0.0, in sixths of the period (3 of 6 is half a period late)');
    put('hole.ball', ballFits && !rowsFit ? 'passed' : 'did not pass', 't6.3.0.0.0 against the rows of a ball of depth 9 and 6,000 elements alone');
  }
  {
    const b = base('o33'), grp = K.tcGroup(b);
    const small = cayleyBall(grp.kind, grp.p0, grp.std.map((g) => g.M), { maxDepth: 8, maxCount: 5000, reach: grp.reach, scale: grp.scale });
    let all = 0, wrong = 0;
    for (const rev of K.tcTurnings(b, 0, 64).list) for (const m of [2, 3, 4, 6]) for (const d of vectors(3, m)) {
      const im = d.map((t, i) => (rev[i] ? { p: [0], t, r: 1 } : { p: [0], t }));
      all++;
      if (mapBall(small, im, m).ok !== K.tcCheck(b, 0, im, m).ok) wrong++;
    }
    put('o33', `${int(wrong)} of ${int(all)}`, 'o33, every turning and every offset vector in 2, 3, 4 and 6 parts: timings a ball of depth 8 and 5,000 elements alone judged wrongly, against tcCheck');
  }
  // 5. the words of a refusal
  for (const [key, sig, address] of [['refuse.632', '*632', 't2.r1.0.0'], ['refuse.33x23', '33*23', 't6.3.0.0.0']]) {
    const b = base(sig), a = tcParse(address), r = K.tcCheck(b, 0, tcImages(a, K.tcGens(b, 0).length), a.m);
    put(key, r.ok ? 'fits' : r.bad, `${show(sig)} at ${address}: what tcCheck says`);
  }
  tcClear();
});
