// corner-core.js — the figure "corner" without the page: two mirrors a and b meeting at a corner of order p (the angle
// π/p between them), each keeping time or turning it round, their offsets τa and τb in m-th parts of the period. The
// corner's group is ⟨a, b | a², b², (ab)^p⟩. Every relation must come back to where it began, in time too, and each
// gives one linear equation in the offsets mod m once the turnings are fixed: its twisted row (law.js twistSums,
// src/tc-group.js:268-276). The figure, code/check.mjs and anyone with Node import this file; it touches no page.
import { twistSums, offsetsFit, turningsOf, valMul, valIsId, mod, gcd } from '../law.js';

/** The corners the figure offers (the order p: the angle is π/p) and its divisions of the period (Period ÷). */
export const PS = [2, 3, 4, 6];
export const MS = [2, 3, 4, 6, 8, 12];
/** The period in seconds: TC_PERIOD (src/tc-store.js:161). */
export const T = 6;

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** A power as a superscript: 6 → ⁶. */
export const sup = (n) => String(n).split('').map((d) => SUP[d]).join('');

/** The three relations as law.js words of the generators a = 0 and b = 1: a², b² and (ab)^p. */
export function relations(p) {
  return [
    { name: 'a²', word: [[0, 1], [0, 1]] },
    { name: 'b²', word: [[1, 1], [1, 1]] },
    { name: `(ab)${sup(p)}`, word: Array.from({ length: 2 * p }, (_, i) => [i % 2, 1]) },
  ];
}

/** A mirror's value as law.js writes it: turns, whether it turns time round; t, its offset in m-th parts. */
export const value = (turns, t) => (turns ? { p: [0], t, r: 1 } : { p: [0], t });
const ID = { p: [0], t: 0 };

/**
 * The relations' twisted rows under the turning (ra, rb), with law.js twistSums: c, the numbers with
 * τ(word) = c[0] τa + c[1] τb, and sign, whether the whole word turns time round (−1).
 */
export function twistedRows(p, ra, rb) {
  const signs = [ra ? -1 : 1, rb ? -1 : 1];
  return relations(p).map((rel) => ({ ...rel, ...twistSums(rel.word, signs, 2) }));
}

/** Whether the turning is a map of the group onto Z/2: no relation turns time round (every sign +1). */
export const turningFits = (p, ra, rb) => twistedRows(p, ra, rb).every((r) => r.sign === 1);

/** The turnings law.js turningsOf finds from the plain rows (the exponent sums mod 2), as strings 'ab': '00', '10', …. */
export function turnings(p) {
  const plain = relations(p).map((rel) => twistSums(rel.word, null, 2).c);
  return turningsOf(plain, 2).list.map((v) => v.join(''));
}

/**
 * The m × m grid: fits[τa][τb], law.js offsetsFit on the twisted rows, when the turning fits; when it does not, none
 * fit. With the rows, whether the turning fits, and how many pairs fit.
 */
export function grid(p, ra, rb, m) {
  const rows = twistedRows(p, ra, rb), ok = rows.every((r) => r.sign === 1);
  const fits = Array.from({ length: m }, (_, ta) => Array.from({ length: m }, (_, tb) => ok && offsetsFit(rows.map((r) => r.c), [ta, tb], m)));
  let count = 0;
  for (const col of fits) for (const f of col) if (f) count++;
  return { rows, ok, fits, count };
}

/**
 * The relations multiplied out as motions of the period's circle (law.js valMul), letter by letter: what a², b² and
 * (ab)^p come back as, and whether all three are the identity. This is the brute force the grid is checked against.
 */
export function walk(p, ra, rb, ta, tb, m) {
  const a = value(ra, ta), b = value(rb, tb);
  const prods = relations(p).map((rel) => {
    const v = rel.word.reduce((acc, [g]) => valMul(acc, g ? b : a, m), ID);
    return { name: rel.name, v, back: valIsId(v) };
  });
  return { a, b, prods, fits: prods.every((x) => x.back) };
}

/**
 * Around the corner from home, anticlockwise: the values of the 2p sectors (sector 0 is home, between b and a), found
 * by crossing a, b, a, … with the rule of the copies v(Cw) = v(C)·φ(w), and what home is reached as after all 2p
 * walls: (ab)^p.
 */
export function sectors(p, ra, rb, ta, tb, m) {
  const a = value(ra, ta), b = value(rb, tb), out = [ID];
  let v = ID;
  for (let j = 0; j < 2 * p; j++) { v = valMul(v, j % 2 ? b : a, m); out.push(v); }
  return { values: out.slice(0, 2 * p), arrival: out[2 * p] };
}

/**
 * The twisted sum of (ab)^p written out letter by letter: each letter's term, +τ or −τ, by twistSums on the word cut
 * after it. A letter after an odd number of letters that turn time round counts −1.
 */
export function trace(p, ra, rb) {
  const signs = [ra ? -1 : 1, rb ? -1 : 1], word = relations(p)[2].word;
  const terms = [];
  for (let j = 0; j < word.length; j++) {
    const g = word[j][0];
    const before = twistSums(word.slice(0, j), signs, 2).c[g], after = twistSums(word.slice(0, j + 1), signs, 2).c[g];
    terms.push({ g, coef: after - before });
  }
  return terms;
}

/**
 * The rule by hand (the corner rule of section 4, worked out from the app's law): both keep time: 2τa ≡ 2τb ≡ 0 and p(τa + τb) ≡ 0; one turns:
 * p must be even, then only the keeping mirror's 2τ ≡ 0; both turn: p(τa − τb) ≡ 0.
 */
export function ruleFits(p, ra, rb, ta, tb, m) {
  if (!ra && !rb) return mod(2 * ta, m) === 0 && mod(2 * tb, m) === 0 && mod(p * (ta + tb), m) === 0;
  if (ra && rb) return mod(p * (ta - tb), m) === 0;
  if (p % 2) return false;
  return ra ? mod(2 * tb, m) === 0 : mod(2 * ta, m) === 0;
}

/** How many pairs fit, by closed forms worked out separately: a fourth witness. */
export function countByFormula(p, ra, rb, m) {
  if (!ra && !rb) return m % 2 ? 1 : p % 2 ? 2 : 4;
  if (ra && rb) return m * gcd(p, m);
  return p % 2 ? 0 : gcd(2, m) * m;
}

/**
 * The checks code/check.mjs runs: for every p in PS, every turning, every m in MS and every pair of offsets, the grid
 * (offsetsFit on the twisted rows) against the brute force (the relations multiplied out with valMul) and the rule by
 * hand; the turnings the sign allows against law.js turningsOf; and each count against the closed form.
 * Returns { ok, cases, mismatches, counts: [{ p, turning, m, fits }], lines }.
 */
export function checkCorner(ps = PS, ms = MS) {
  let cases = 0, bad = 0;
  const counts = [], lines = [];
  for (const p of ps) {
    const allowed = new Set(turnings(p));
    for (const [ra, rb] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const turning = `${ra}${rb}`;
      if (turningFits(p, ra, rb) !== allowed.has(turning)) { bad++; lines.push(`MISMATCH p=${p} ${turning}: the sign and turningsOf disagree`); }
      for (const m of ms) {
        const G = grid(p, ra, rb, m);
        let n = 0;
        for (let ta = 0; ta < m; ta++) for (let tb = 0; tb < m; tb++) {
          const brute = walk(p, ra, rb, ta, tb, m).fits, lin = G.fits[ta][tb], rule = ruleFits(p, ra, rb, ta, tb, m);
          if (brute !== lin || brute !== rule) { bad++; lines.push(`MISMATCH p=${p} ${turning} m=${m} (${ta},${tb}): valMul ${brute}, rows ${lin}, rule ${rule}`); }
          cases++;
          if (brute) n++;
        }
        if (n !== countByFormula(p, ra, rb, m)) { bad++; lines.push(`MISMATCH p=${p} ${turning} m=${m}: ${n} fit, the closed form says ${countByFormula(p, ra, rb, m)}`); }
        counts.push({ p, turning, m, fits: n });
      }
    }
  }
  lines.push(`${cases} cases (p ${ps.join(', ')}; every turning; m ${ms.join(', ')}; every pair of offsets): the grid, valMul and the rule agree in ${cases - bad}; the turnings agree with turningsOf; every count with the closed form`);
  return { ok: bad === 0, cases, mismatches: bad, counts, lines };
}
