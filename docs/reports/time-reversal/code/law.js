// law.js — the time law of Orbiflow's "Time + Color", copied word for word for the tutorial's figures by
// code/vendor-law.mjs from src/tc-group.js and src/tc-offset-solve.js (last changed in 87a5adcf). Do not edit: run
// node docs/reports/time-reversal/code/vendor-law.mjs, and --check to see whether it is still current.
//
// A value { p, t, r } is a permutation of the colours p, an offset t in m-th parts of the period, and r: 1 where it
// turns time round. Its part in time is the motion x -> +-x + t of the period's circle.

// Augmented rows modulo q, a power of p. Only coefficients prime to p
// are invertible. Each step removes one equation or lowers the power.
function solvePower(rows, k, p, q) {
  if (!rows.length || q === 1) return Array(k).fill(0);
  for (let i = 0; i < rows.length; i++) {
    const j = rows[i].findIndex((x, col) => col < k && x % p !== 0);
    if (j < 0) continue;
    const [pivot] = rows.splice(i, 1);
    for (const row of rows) {
      const a = row[j];
      if (!a) continue;
      for (let c = 0; c <= k; c++) row[c] = mod(pivot[j] * row[c] - a * pivot[c], q);
    }
    const x = solvePower(rows, k, p, q);
    if (!x) return null;
    // The eliminated column was free in the smaller system and starts at zero.
    const rhs = mod(pivot[k] - x.reduce((sum, v, c) => sum + v * pivot[c], 0), q);
    for (let v = 0; v < q; v++) if (pivot[j] * v % q === rhs) { x[j] = v; return x; }
    return null;
  }
  // All coefficients divide by p. Every right-hand side must also divide.
  if (rows.some(row => row[k] % p !== 0)) return null;
  return solvePower(rows.map(row => row.map(x => x / p)), k, p, q / p);
}

/** Keep the requested offset fixed. Solve for changes to the other entries
 * of base so that unconstrained entries can keep their previous values. */
function solveOffsets(rows, base, others, n) {
  const parts = [];
  let left = n;
  for (let p = 2; p <= left; p++) {
    if (left % p) continue;
    let q = 1;
    while (left % p === 0) { q *= p; left /= p; }
    const equations = rows.map(row => {
      const rhs = -base.reduce((sum, v, j) => sum + v * mod(row[j] || 0, q), 0);
      return [...others.map(j => mod(row[j] || 0, q)), mod(rhs, q)];
    });
    const x = solvePower(equations, others.length, p, q);
    if (!x) return null;
    parts.push({ q, x });
  }
  // The card uses small denominators. Find the one residue satisfying
  // every prime-power component directly, one offset at a time.
  const result = base.slice();
  for (let c = 0; c < others.length; c++) {
    let d = 0;
    while (d < n && !parts.every(({ q, x }) => d % q === x[c])) d++;
    if (d === n) return null;
    const j = others[c];
    result[j] = mod(base[j] + d, n);
  }
  return result;
}

const mod = (x, n) => ((x % n) + n) % n;

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };

/**
 * How a word's offset in time is made of its letters' offsets, where the generators `signs` (+1, or −1 for one that
 * turns time round) say which way time runs after each letter: the numbers c with  τ(word) = Σ c[i] τ[i].
 * A letter g after a part of the word that turns time round counts −1; an inverse g⁻¹ has the offset −s(g) τ(g).
 * With every sign +1 these are the exponent sums. And `sign`: whether the whole word turns time round (−1).
 */
function twistSums(word, signs, k) {
  const c = new Array(k).fill(0);
  let sg = 1;
  for (const [g, e] of word) {
    const s = signs && signs[g] < 0 ? -1 : 1;
    if (e > 0) { c[g] += sg; sg *= s; } else { sg *= s; c[g] -= sg; }
  }
  return { c, sign: sg };
}

/** Put a vector into a basis of a lattice of integer vectors, kept in echelon form (rows with their first numbers in different places, positive). */
function latticeAdd(basis, vIn) {
  let v = Array.from(vIn);
  const k = v.length;
  for (let c = 0; c < k; c++) {
    if (!v[c]) continue;
    const ri = basis.findIndex((r) => r.piv === c);
    if (ri < 0) {
      if (v[c] < 0) v = v.map((x) => -x);
      basis.push({ piv: c, v });
      basis.sort((a, b) => a.piv - b.piv);
      return true;
    }
    let b = basis[ri].v;
    while (v[c]) {
      const q = Math.floor(b[c] / v[c]);
      const nb = b.map((x, i) => x - q * v[i]);
      b = v; v = nb;
    }
    if (b[c] < 0) b = b.map((x) => -x);
    basis[ri].v = b;
  }
  return false;
}

/** Whether the offsets d (one per generator, in Z/n) respect every relation of the lattice. */
function offsetsFit(rows, d, n) {
  for (const r of rows) {
    let s = 0;
    for (let i = 0; i < r.length; i++) s += r[i] * (d[i] || 0);
    if (mod(s, n)) return false;
  }
  return true;
}

/**
 * The offsets nearest to `d` that fit, with generator `i` given the offset `v`: as few of the others changed as can
 * be (none, then one, then two; then any that fit). Null if generator i cannot have the offset v at all.
 */
function offsetsWith(rows, d, n, i, v) {
  const k = d.length, base = d.map((x) => mod(x || 0, n));
  base[i] = mod(v, n);
  if (offsetsFit(rows, base, n)) return base;
  const others = []; for (let j = 0; j < k; j++) if (j !== i) others.push(j);
  for (const j of others) for (let x = 0; x < n; x++) {
    if (x === base[j]) continue;
    const t = base.slice(); t[j] = x;
    if (offsetsFit(rows, t, n)) return t;
  }
  for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) {
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
      const t = base.slice(); t[others[a]] = x; t[others[b]] = y;
      if (offsetsFit(rows, t, n)) return t;
    }
  }
  const fit = solveOffsets(rows, base, others, n);
  return fit && offsetsFit(rows, fit, n) ? fit : null;
}

/** The offsets generator i can have in some fitting map into Z/n (a subgroup of Z/n, as a sorted list). */
function offsetsOpen(rows, k, n, i) {
  const out = [0], zero = new Array(k).fill(0);
  for (let v = 1; v < n; v++) if (offsetsWith(rows, zero, n, i, v)) out.push(v);
  return out;
}

/**
 * The relations of offsets in Z/n, made ready to be solved: the rows with n itself for every generator put among
 * them, in echelon form, one row for each generator with its first number at that generator's place. That number
 * divides n, and it is how many offsets the generator can have once those after it are chosen: whatever they are,
 * as long as they fit the rows after it. (The fitting offsets are as many as the product of those numbers, which is
 * all there could be if every choice went on: so none runs into a wall.) Rows of k numbers, by generator.
 */
function solvedRows(rows, k, n) {
  const basis = [];
  for (const r of rows) latticeAdd(basis, r.map((x) => mod(x, n)));
  for (let i = 0; i < k; i++) latticeAdd(basis, Array.from({ length: k }, (_, j) => (j === i ? n : 0)));
  const out = new Array(k).fill(null);
  for (const r of basis) out[r.piv] = r.v;
  return out;
}

/**
 * The offsets nearest to `d` that fit the rows: as few generators changed as can be (none, one, two, …). `fixed`: a
 * generator whose offset in `d` must stand (−1: none must). Null where a fixed offset cannot stand at all.
 * `most`: beyond this many changes the search takes the first that fits, without counting.
 */
function offsetsNear(rows, d, n, fixed = -1, most = 4) {
  const k = d.length, want = d.map((x) => mod(x || 0, n));
  if (offsetsFit(rows, want, n)) return want;
  const S = solvedRows(rows, k, n), t = new Array(k).fill(0);
  if (S.some((r) => !r)) return null;
  // (the offsets generator j may have, those after it chosen: one of them, then the others a step n / S[j][j] apart)
  const first = (j) => {
    let rest = 0;
    for (let i = j + 1; i < k; i++) rest += S[j][i] * t[i];
    return mod(-mod(rest, n) / S[j][j], n / S[j][j]);
  };
  // (with at most `left` generators changed, the later ones first)
  const go = (j, left) => {
    if (j < 0) return true;
    const step = n / S[j][j], f = first(j);
    if (mod(want[j] - f, step) === 0) { t[j] = want[j]; if (go(j - 1, left)) return true; }
    if (j === fixed || left <= 0) return false;
    for (let u = 0; u < S[j][j]; u++) {
      const v = f + u * step;
      if (v === want[j]) continue;
      t[j] = v;
      if (go(j - 1, left - 1)) return true;
    }
    return false;
  };
  for (let D = 0; D <= Math.min(k, most); D++) if (go(k - 1, D)) return t.slice();
  if (go(k - 1, k)) return t.slice();
  return null;
}

/**
 * Every way the generators can turn time round: the maps of the group into Z/2, each as k numbers 0 or 1, the one
 * that turns nothing first, then those that turn the fewest generators. At most `most` (a surface of many handles
 * has thousands); `all`: whether that is every one.
 */
function turningsOf(rows, k, most = 64) {
  // the rows in Z/2, in echelon form: each pivot's generator is then fixed by the free ones
  const A = rows.map((r) => r.map((x) => mod(x, 2))), piv = [];
  let rank = 0;
  for (let c = 0; c < k && rank < A.length; c++) {
    let at = -1;
    for (let i = rank; i < A.length; i++) if (A[i][c]) { at = i; break; }
    if (at < 0) continue;
    [A[rank], A[at]] = [A[at], A[rank]];
    for (let i = 0; i < A.length; i++) if (i !== rank && A[i][c]) for (let j = 0; j < k; j++) A[i][j] ^= A[rank][j];
    piv.push(c);
    rank++;
  }
  const free = [];
  for (let c = 0; c < k; c++) if (!piv.includes(c)) free.push(c);
  const total = free.length < 30 ? 2 ** free.length : Infinity, count = Math.min(total, Math.max(1, most)), list = [];
  for (let b = 0; b < (free.length < 12 ? total : 4096); b++) {
    const v = new Array(k).fill(0);
    free.forEach((c, j) => { v[c] = (b >> j) & 1; });
    piv.forEach((c, i) => { let x = 0; for (const f of free) if (A[i][f] && v[f]) x ^= 1; v[c] = x; });
    list.push(v);
  }
  const weight = (v) => v.reduce((a, x) => a + x, 0);
  list.sort((a, b) => weight(a) - weight(b) || a.join('').localeCompare(b.join('')) * -1);
  return { list: list.slice(0, count), all: total <= count, total };
}

const permId = (n) => Array.from({ length: n }, (_, i) => i);

/** First q, then p. */
const permMul = (p, q) => q.map((x) => p[x]);

function permInv(p) { const out = new Array(p.length); for (let i = 0; i < p.length; i++) out[p[i]] = i; return out; }

const permIsId = (p) => p.every((x, i) => x === i);

const valKey = (v) => v.p.join('.') + '|' + v.t + (v.r ? 'r' : '');

const valMul = (a, b, m) => {
  const t = mod(a.r ? a.t - b.t : a.t + b.t, m);
  return !a.r !== !b.r ? { p: permMul(a.p, b.p), t, r: 1 } : { p: permMul(a.p, b.p), t };
};

const valInv = (a, m) => (a.r ? { p: permInv(a.p), t: a.t, r: 1 } : { p: permInv(a.p), t: mod(-a.t, m) });

const valIsId = (a) => a.t === 0 && !a.r && permIsId(a.p);

/** Which way time runs in the copies of a value: +1, or −1 where it turns time round. */
const valDir = (v) => (v && v.r ? -1 : 1);

/**
 * The time (in periods) the home copy shows while a copy of the value v shows the time x (in periods): the value's
 * motion undone, ±(x − t/m).
 */
const valTime = (v, m, x) => (v && v.r ? -1 : 1) * (x - (m > 0 ? (v ? v.t : 0) / m : 0));

export { solvePower, solveOffsets, mod, gcd, twistSums, latticeAdd, offsetsFit, offsetsWith, offsetsOpen, solvedRows, offsetsNear, turningsOf, permId, permMul, permInv, permIsId, valKey, valMul, valInv, valIsId, valDir, valTime };
