// dial-core.js — the dial's law, with no DOM, so that Node can check it (code/dial-check.mjs).
//
// A value { p, t, r } of the time law moves the period's circle: x ↦ ±x + t/m, with x in parts of the period and the
// minus where the value turns time round (r = 1). Keeping time with t ≠ 0 turns the circle by t/m; keeping it with
// t = 0 moves nothing; turning time round mirrors the circle in the axis through t/2m and t/2m + ½, the two moments it
// leaves where they are. The product A·B is law.js valMul(A, B), the app's word for word: B first, then A, so that
// (A·B)(x) = A(B(x)). The values a dial can be set to, 2m of them for each m, are the dihedral group D_m.
import { valMul, valKey, valTime, permId, mod } from '../law.js';

/** The period in seconds (TC_PERIOD), and the numbers of parts the dial offers. */
export const T = 6;
export const MS = [2, 3, 4, 6];

const frac = (x) => x - Math.floor(x);
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** A value of one colour: offset t (whole m-th parts of the period), turning time round where r is truthy. */
export const value = (t, r, m) => (r ? { p: [0], t: mod(t, m), r: 1 } : { p: [0], t: mod(t, m) });
/** A value as the address writes it: r before the offset where it turns time round (r1, 3). */
export const nameOf = (v) => (v.r ? 'r' : '') + v.t;
/** Whether two values are one. */
export const same = (a, b) => valKey(a) === valKey(b);
/** The product A·B: B first, then A (law.js valMul). */
export const times = (a, b, m) => valMul(a, b, m);

/** Where the value v takes the moment x of the circle (x, and the answer, in parts of the period: 0 to 1). */
export const moveOf = (v, m, x) => frac((v.r ? -x : x) + v.t / m);

/**
 * What kind of motion v is: { kind: 'still' }, { kind: 'turn', by } (by = t/m, 0 < by < 1, the circle turned that far
 * forwards), or { kind: 'mirror', fixed: [f, f + ½] } (f = t/2m: the two moments the mirror leaves where they are).
 */
export function motionOf(v, m) {
  if (v.r) { const f = frac(v.t / (2 * m)); return { kind: 'mirror', fixed: [f, frac(f + 0.5)] }; }
  if (!v.t) return { kind: 'still' };
  return { kind: 'turn', by: v.t / m };
}

/** How many times v must be done to come back: 1 for 0, 2 for a mirror, m/gcd(t, m) for a turn. */
export function orderOf(v, m) {
  if (v.r) return 2;
  return v.t ? m / gcd(v.t, m) : 1;
}

/**
 * Every value the given values make by products, the identity first and then in the order imageOf finds them
 * (src/tc-group.js: each value found so far times each generator in turn). Returns the list.
 */
export function generated(gens, m, cap = 96) {
  const id = { p: permId(1), t: 0 };
  const list = [id], seen = new Set([valKey(id)]);
  for (let h = 0; h < list.length; h++) {
    for (const g of gens) {
      const v = valMul(list[h], g, m), key = valKey(v);
      if (seen.has(key)) continue;
      if (list.length >= cap) return list;
      seen.add(key);
      list.push(v);
    }
  }
  return list;
}

/** All 2m values at m, the m that keep time first (0, 1, …), then the m that turn it round (r0, r1, …). */
export const allValues = (m) => [...Array.from({ length: m }, (_, t) => value(t, 0, m)), ...Array.from({ length: m }, (_, t) => value(t, 1, m))];

/** Of the (2m)² ordered pairs (A, B), how many have A·B = B·A. */
export function commuting(m) {
  const all = allValues(m);
  let n = 0;
  for (const a of all) for (const b of all) if (same(valMul(a, b, m), valMul(b, a, m))) n++;
  return { pairs: n, of: all.length * all.length };
}

/**
 * The moment the home copy shows while the copy of v shows x (law.js valTime, in parts of the period, 0 to 1): the
 * dial's motion undone. The law reads the dial backwards: valTime(v, m, moveOf(v, m, x)) = x.
 */
export const homeOf = (v, m, x) => frac(valTime(v, m, x));

/** The presets: the values of ∗642 at tc=t4.r1.0.r2 (a = r1, b = 0, c = r2 at m = 4), and one pair of mirrors at
 *  right angles. Each names the two values it sets. */
export const PRESETS = [
  { id: 'ac', text: 'a and c of ∗642', title: 'A = a = r1, B = c = r2 at m = 4 (tc=t4.r1.0.r2): a·c = 3, c·a = 1', m: 4, A: [1, 1, 'a'], B: [2, 1, 'c'] },
  { id: 'ab', text: 'a and b of ∗642', title: 'A = a = r1, B = b = 0 at m = 4 (tc=t4.r1.0.r2): b moves nothing', m: 4, A: [1, 1, 'a'], B: [0, 0, 'b'] },
  { id: 'right', text: 'mirrors at right angles', title: 'A = r0, B = r2 at m = 4: axes a quarter of the circle apart', m: 4, A: [0, 1, null], B: [2, 1, null] },
];
