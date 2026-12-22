#!/usr/bin/env node
// law-algebra.mjs — a model written for this page: the algebra of a timing, worked out with the app's own pieces
// (src/tc-group.js: valMul, valInv, twistSums, turningsOf, offsetsFit; src/tc-kernel.js on the real surfaces) and set
// against brute force.
//   1  values: the order of a product matters (valMul at m = 4); the torus's commutator under a timing;
//   2  the clock's zero: four addresses of ∗642 that are one animation, each started later than the one before;
//   3  twisted rows of the relations the page quotes (twistSums), and the Fox derivative worked symbolically against
//      twistSums on 2,000 random words (seeded);
//   4  the corner rule against the solver on a corner of two mirrors (p = 2 to 8, every turning, m in 2, 3, 4, 5, 6,
//      8, 12, every pair of offsets), and on every surface of the app whose group is a polygon of mirrors.
//
//   node docs/reports/time-reversal/code/models/law-algebra.mjs [--check | --write]      (about a second)
import { model, src, vec, int, lcg } from './lib.mjs';

const G = await src('tc-group.js');
const K = await src('tc-kernel.js');
const { makeModel } = await src('model.js');
const { baseFluidDomain } = await src('fluid-domain.js');
const { tcClear } = await src('tc-store.js');
const { valMul, valInv, twistSums, turningsOf, offsetsFit, reduceWord } = G;

const mod = (x, n) => ((x % n) + n) % n;
const name = (v) => (v.r ? `r${v.t}` : String(v.t));
const val = (text) => (text[0] === 'r' ? { p: [0], t: +text.slice(1), r: 1 } : { p: [0], t: +text });
const rep = (w, p) => Array.from({ length: p }, () => w).flat();
/** a word from letters, capitals for inverses: 'abAB' */
const W = (s) => [...s].map((ch) => [ch.toLowerCase().charCodeAt(0) - 97, ch === ch.toLowerCase() ? 1 : -1]);
function* vectors(k, n) { for (let code = 0; code < n ** k; code++) yield Array.from({ length: k }, (_, i) => Math.floor(code / n ** i) % n); }

await model('law-algebra', 'the algebra of a timing, with the app\'s own pieces and against brute force (a model written for this page)', (put, note) => {
  // 1. values
  put('order.r1x1', name(valMul(val('r1'), val('1'), 4)), 'valMul(r1, 1) at m = 4: the second turn signed by the first value\'s turn');
  put('order.1xr1', name(valMul(val('1'), val('r1'), 4)), 'valMul(1, r1) at m = 4: the other order');
  {
    const a = val('r1'), b = val('1'), m = 4;   // a turns time with any offset, b keeps it at a quarter of the period
    const v = valMul(valMul(valMul(a, b, m), valInv(a, m), m), valInv(b, m), m);
    put('torus.commutator', name(v), 'on the torus at m = 4, a turning time and b a quarter late: the value of a b a⁻¹ b⁻¹');
  }

  // 2. the clock's zero: copy w shows phase frac(ε(s/T − τ/m)); is each address the one before, started later?
  {
    const T = 6, m = 4, addresses = ['t4.r1.0.r2', 't4.r0.0.r1', 't4.r3.0.r0', 't4.r2.0.r3'];
    const gens = (addr) => addr.slice(3).split('.').map(val);
    const words = [[]];
    for (let len = 1; len <= 5; len++) for (const w of vectors(len, 3)) words.push(w);
    const valueOf = (g, w) => w.reduce((acc, i) => valMul(acc, g[i], m), { p: [0], t: 0 });
    const phase = (v, s) => mod((v.r ? -1 : 1) * (s / T - v.t / m), 1);
    const delays = [];
    for (let i = 1; i < addresses.length; i++) {
      const A = gens(addresses[i - 1]), B = gens(addresses[i]);
      const fits = [];
      // the clock's zero moved z later, in hundredths of a second: when the clock reads s, every copy of B shows what
      // the same copy of A shows when the clock reads s + z (the fluid's own times read z later too)
      for (let k = 0; k < 600; k++) {
        const z = k / 100;
        const same = words.every((w) => [0.3, 1.7, 4.1].every((s) => {
          const x = mod(phase(valueOf(B, w), s) * T + z - phase(valueOf(A, w), s + z) * T + T / 2, T) - T / 2;
          return Math.abs(x) < 1e-9;
        }));
        if (same) fits.push(z);
      }
      delays.push(fits.join(' or '));
    }
    note(`${addresses.join(', ')}: each the one before with the clock's zero moved later by ${delays.join('; ')} s (every copy up to 5 letters)`);
    if (new Set(delays).size !== 1) throw new Error('the four addresses are not one animation at equal delays');
    put('zero.delay', delays[0].split(' or ')[0], `each of ${addresses.join(', ')} is the one before with the clock's zero moved this many seconds later (or half a period more)`);
    note(`τ_a − τ_c mod 4 at the four: ${addresses.map((a) => { const g = gens(a); return mod(g[0].t - g[2].t, m); }).join(', ')}`);
  }

  // 3. twisted rows
  const twisted = (word, turns, k) => vec(twistSums(word, turns.map((x) => (x ? -1 : 1)), k).c);
  put('row.ca4', twisted(rep(W('ca'), 4), [1, 0, 1], 3), '∗642 under the turning 101 (a and c turn): the twisted row of (ca)⁴');
  {
    const r = twistSums(rep(W('ca'), 4), [-1, 1, -1], 3).c, d = [1, 0, 2];   // t4.r1.0.r2
    note(`that row times the offsets of t4.r1.0.r2 (1, 0, 2): ${r.reduce((s, c, i) => s + c * d[i], 0)}, a whole period`);
  }
  put('row.642', [twisted(rep(W('ab'), 6), [1, 0, 1], 3), twisted(rep(W('bc'), 2), [1, 0, 1], 3)].join(', '), '∗642 under 101: the rows of (ab)⁶ and of (bc)²');
  put('row.333', twisted(rep(W('ac'), 3), [1, 1, 1], 3), '∗333 with all three mirrors turning: the row of (ac)³');
  put('row.o', `${twisted(W('abAB'), [1, 0], 2)}; ${twisted(W('abAB'), [1, 1], 2)}`, 'the torus\'s a b a⁻¹ b⁻¹ with a turning; with a and b turning');
  {
    const word = rep(W('cdaDCb'), 3);
    put('row.33x23', `${twisted(word, [0, 0, 0, 0], 4)}; ${twisted(word, [1, 1, 0, 0], 4)}`, '33∗23\'s (c d a d⁻¹ c⁻¹ b)³ with nothing turning; under 1100');
  }
  {
    // the Fox derivative of a word, worked symbolically and pushed through the signs, against twistSums
    const fox = (word, eps, k) => Array.from({ length: k }, (_, g) => word.reduce((sum, [h, e], i) => {
      if (h !== g) return sum;
      const before = word.slice(0, i).reduce((s, [x]) => s * eps[x], 1);   // ε of the prefix (ε(g⁻¹) = ε(g))
      return sum + (e > 0 ? before : -before * eps[g]);
    }, 0));
    const rnd = lcg(12345);
    let agree = 0;
    const N = 2000;
    for (let trial = 0; trial < N; trial++) {
      const k = 1 + Math.floor(rnd() * 4), len = 1 + Math.floor(rnd() * 9);
      const word = Array.from({ length: len }, () => [Math.floor(rnd() * k), rnd() < 0.5 ? 1 : -1]);
      const eps = Array.from({ length: k }, () => (rnd() < 0.5 ? 1 : -1));
      const theirs = twistSums(word, eps, k), mine = fox(word, eps, k);
      if (mine.every((c, i) => c === theirs.c[i]) && theirs.sign === word.reduce((s, [g]) => s * eps[g], 1)) agree++;
    }
    put('fox', `${int(agree)} of ${int(N)}`, 'random words (seeded): twistSums against the Fox derivative worked out symbolically, the same row and sign');
  }

  // 4a. the corner rule on a corner of two mirrors: a², b², (ab)^p
  {
    let cases = 0, bad = 0;
    for (let p = 2; p <= 8; p++) {
      const rels = [W('aa'), W('bb'), rep(W('ab'), p)];
      const ways = new Set(turningsOf(rels.map((w) => twistSums(w, null, 2).c), 2, 64).list.map((v) => v.join('')));
      for (const [ra, rb] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        if (ways.has(`${ra}${rb}`) !== !(ra !== rb && p % 2 === 1)) bad++;
        if (!ways.has(`${ra}${rb}`)) continue;
        const rows = rels.map((w) => twistSums(w, [ra ? -1 : 1, rb ? -1 : 1], 2).c);
        for (const m of [2, 3, 4, 5, 6, 8, 12]) for (const [x, y] of vectors(2, m)) {
          const rule = !ra && !rb ? mod(2 * x, m) === 0 && mod(2 * y, m) === 0 && (p % 2 === 0 || x === y)
            : ra && !rb ? mod(2 * y, m) === 0 : !ra && rb ? mod(2 * x, m) === 0 : mod(p * (x - y), m) === 0;
          if (offsetsFit(rows, [x, y], m) !== rule) bad++;
          cases++;
        }
      }
    }
    put('corner.cases', int(cases), 'a corner of two mirrors of order p = 2 to 8: every turning, every m in 2, 3, 4, 5, 6, 8, 12 and every pair of offsets, the rule against the solver');
    put('corner.bad', String(bad), 'of those, where the rule and the solver disagree');
  }
  // 4b. the same rule on every surface of the app whose group is a polygon of mirrors
  {
    let cases = 0, bad = 0;
    const sigs = ['*642', '*632', '*442', '*333', '*2222', '*732', '*237', '*2223', '*532', '*432', '*3333'];
    for (const sig of sigs) {
      tcClear();
      const base = baseFluidDomain(makeModel(sig)), gens = K.tcGens(base, 0), k = gens.length;
      if (!gens.every((g) => g.what.type === 'mirror')) throw new Error(`${sig}: not a polygon of mirrors`);
      const corners = [];
      for (const w0 of K.tcRelations(base).words) {
        const w = reduceWord(w0);
        if (w.length < 4 || w.length % 2) continue;
        const x = w[0][0], y = w[1][0];
        if (x !== y && w.every(([g, e], i) => e === 1 && g === (i % 2 ? y : x))) corners.push({ x, y, p: w.length / 2 });
      }
      for (const rev of K.tcTurnings(base, 0, 64).list) {
        const rows = K.tcRows(base, 0, rev.some(Boolean) ? rev : null);
        for (const m of k <= 3 ? [2, 3, 4, 5, 6, 8, 12] : [2, 3, 4, 6]) for (const d of vectors(k, m)) {
          let rule = gens.every((_, i) => rev[i] || mod(2 * d[i], m) === 0);
          for (const { x, y, p } of corners) {
            if (!rev[x] && !rev[y] && mod(p * (d[x] + d[y]), m)) rule = false;
            if (rev[x] && rev[y] && mod(p * (d[x] - d[y]), m)) rule = false;
            if (rev[x] !== rev[y] && p % 2) rule = false;
          }
          if (rule !== offsetsFit(rows, d, m)) bad++;
          cases++;
        }
      }
    }
    tcClear();
    note(`the surfaces: ${sigs.join(' ')} (m up to 12 with three mirrors, up to 6 with four)`);
    put('polygon.cases', int(cases), 'every surface of the app whose group is a polygon of mirrors: every turning, every offset vector, the corner rule against the solver\'s rows (tcRows, offsetsFit)');
    put('polygon.bad', String(bad), 'of those, where the rule and the solver disagree');
  }

});
