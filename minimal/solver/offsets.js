import { mod, range } from '../math.js';
import { action } from './actions.js';

// A relation is a linear equation in the offsets once reversals are fixed.
// The coefficient of a generator is the offset that the relation gives
// when that generator alone moves the clock by one tick. Count on a clock
// of lcm(1, …, 12) ticks, so that the rows serve every period.
const clock = { n: 1, m: 27720 };
export function rowsOf({ gens, relations }, rev = []) {
  const columns = gens.map((_, i) =>
    action(
      clock,
      gens.map((_, j) => ({ p: [0], t: Number(i === j), r: rev[j] ?? 0 })),
    ),
  );
  return relations.map((word) => columns.map((act) => act(word).t)).filter((row) => row.some(Boolean));
}

// Solve for k unknowns modulo a prime power q. A row ends in its right
// hand side. A coefficient prime to p is invertible, so its unknown can be
// eliminated from the other rows. If none exist, p divides every left hand
// side and must divide the right ones too. Divide the whole system and
// continue. An unknown that is never determined is zero.
function eliminate(rows, k, p, q) {
  if (q === 1) return Array(k).fill(0);
  const unit = (row) => row.findIndex((v, i) => i < k && v % p);
  const row = rows.find((r) => unit(r) >= 0);
  if (!row) {
    const divided = rows.map((r) => r.map((v) => v / p));
    return divided.every((r) => Number.isInteger(r[k])) ? eliminate(divided, k, p, q / p) : null;
  }
  const i = unit(row),
    inverse = range(q).find((v) => mod(v * row[i], q) === 1);
  const others = rows.filter((r) => r !== row);
  const rest = others.map((r) => r.map((v, j) => mod(v - r[i] * inverse * row[j], q)));
  const x = eliminate(rest, k, p, q);
  return x?.with(i, mod(inverse * x.reduce((sum, v, j) => sum - row[j] * v, row[k]), q));
}

// A clock has at most twelve divisions.
function primePowers(m) {
  return [2, 3, 5, 7, 11].flatMap((p) => {
    let q = 1;
    while (m % (p * q) === 0) q *= p;
    return q > 1 ? [[p, q]] : [];
  });
}

// Find the null offsets and keep the others. A pin moves its column to the
// right hand side, where null counts as zero. Combining the residues by
// direct lookup only takes up to twelve comparisons for each offset.
export function fill(rows, pins, m) {
  const system = rows.map((row) => [
    ...row.map((v, i) => (pins[i] === null ? v : 0)),
    -row.reduce((sum, v, i) => sum + v * pins[i], 0),
  ]);
  const parts = primePowers(m).map(([p, q]) => ({ q, x: eliminate(system, pins.length, p, q) }));
  if (!parts.every(({ x }) => x)) return null;
  return pins.map((pin, i) => pin ?? range(m).find((v) => parts.every(({ q, x }) => v % q === x[i])));
}

const pinned = (k, i, v) => Array(k).fill(null).with(i, v);
export const openOffsets = (rows, k, m, i) => range(m).filter((v) => fill(rows, pinned(k, i, v), m));

// Any nontrivial subgroup of Z/m contains an element of prime order.
export const canShift = (rows, k, m) =>
  primePowers(m).some(([p]) => range(k).some((i) => fill(rows, pinned(k, i, m / p), m)));

// The selected chip is fixed. Keep each other choice when compatible,
// starting with nonzero settings to avoid losing deliberate edits.
export function nearest(rows, prev, m, index, value) {
  const pins = prev.map((_, i) => (i === index ? value : null));
  if (!fill(rows, pins, m)) return null;
  for (const i of range(prev.length).sort((a, b) => !!prev[b] - !!prev[a])) {
    pins[i] ??= prev[i];
    if (!fill(rows, pins, m)) pins[i] = null;
  }
  return fill(rows, pins, m);
}

// The first 64 consistent ways to reverse the generators.
export function directions(rows, k) {
  const list = [];
  function extend(pins, i) {
    if (list.length === 64 || !fill(rows, pins, 2)) return;
    if (i === k) list.push(pins);
    else for (const r of [0, 1]) extend(pins.with(i, r), i + 1);
  }
  extend(Array(k).fill(null), 0);
  return list;
}

export function redivide(values, from, to) {
  const scaled = values.map((v) => (v * to) / from);
  return scaled.every(Number.isInteger) ? scaled : null;
}
