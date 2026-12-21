import { identity, mod } from './actions.js';

// A relation is a linear equation in the offsets once reversals are
// fixed. A reversing prefix negates all later offsets. For an inverse
// letter the sign of that letter itself matters too.
export function rowsOf(basis, rev = []) {
  const rows = [];
  for (const w of basis.relations) {
    const row = Array(basis.gens.length).fill(0);
    let sign = 1;
    for (const l of w) {
      const i = Math.abs(l) - 1,
        dir = rev[i] ? -1 : 1;
      row[i] += sign * (l < 0 ? -dir : 1);
      sign *= dir;
    }
    if (row.some(Boolean)) rows.push(row);
  }
  return rows;
}

function primePowers(m) {
  const factors = [];
  for (let p = 2; p <= m; p++) {
    let q = 1;
    while (m % p === 0) {
      m /= p;
      q *= p;
    }
    if (q > 1) factors.push([p, q]);
  }
  return factors;
}

// Row reduction modulo a prime power q. A coefficient prime to p is
// invertible. If none exist, the left hand side is divisible by p, so
// the right hand side must be too. Divide the whole system and continue.
function eliminate(rows, k, p, q) {
  const pivots = [],
    answer = Array(k).fill(0);
  while (q > 1 && rows.length) {
    const j = rows.findIndex((r) => r.some((v, i) => i < k && v % p));
    if (j < 0) {
      if (rows.some((r) => r[k] % p)) return null;
      rows = rows.map((r) => r.map((v) => v / p));
      q /= p;
      continue;
    }
    const [row] = rows.splice(j, 1);
    const i = row.findIndex((v) => v % p);
    let inverse = 1;
    while (mod(row[i] * inverse, q) !== 1) ++inverse;
    const pivot = row.map((v) => mod(v * inverse, q));
    pivots.push({ i, pivot, q });
    rows = rows.map((r) => r.map((v, c) => mod(v - r[i] * pivot[c], q)));
  }
  for (const { i, pivot, q } of pivots.reverse()) {
    answer[i] = mod(
      answer.reduce((v, x, j) => v - pivot[j] * x, pivot[k]),
      q,
    );
  }
  return answer;
}

// Solve all pins simultaneously. Combining prime power residues by
// direct lookup only takes up to twelve comparisons per generator.
export function fill(rows, pins, m) {
  const free = identity(pins.length).filter((i) => pins[i] === null);
  const system = rows.map((r) => [...free.map((i) => r[i]), -pins.reduce((s, x, i) => s + x * r[i], 0)]);
  const parts = [];
  for (const [p, q] of primePowers(m)) {
    const x = eliminate(system.slice(), free.length, p, q);
    if (!x) return null;
    parts.push({ q, x });
  }
  const out = pins.slice();
  free.forEach((i, j) => {
    out[i] = identity(m).find((v) => parts.every(({ q, x }) => v % q === x[j]));
  });
  return out;
}

export function offsetsOpen(rows, k, m, i) {
  const pins = Array(k).fill(null);
  return identity(m).filter((v) => {
    pins[i] = v;
    return fill(rows, pins, m);
  });
}

export function countOpen(rows, k, m) {
  // Any nontrivial subgroup of Z/m contains an element of prime order.
  const pins = Array(k).fill(null);
  return primePowers(m).some(([p]) =>
    pins.some((_, i) => {
      pins[i] = m / p;
      const open = fill(rows, pins, m);
      pins[i] = null;
      return open;
    }),
  );
}

// The selected chip is fixed. Keep each other choice when compatible,
// starting with nonzero settings to avoid losing deliberate edits.
export function nearest(rows, prev, m, index, value) {
  const pins = Array(prev.length).fill(null);
  if (index != null) pins[index] = value;
  let answer = fill(rows, pins, m);
  if (!answer) return null;
  for (const i of identity(prev.length).sort((a, b) => !!prev[b] - !!prev[a])) {
    if (i === index) continue;
    pins[i] = prev[i];
    if (answer[i] === prev[i]) continue;
    const next = fill(rows, pins, m);
    if (next) answer = next;
    else pins[i] = null;
  }
  return answer;
}

export function directions(rows, k) {
  const list = [],
    pins = Array(k).fill(null);
  function visit(i) {
    if (i === k) return list.push(pins.slice());
    for (const b of [0, 1]) {
      pins[i] = b;
      if (list.length < 64 && fill(rows, pins, 2)) visit(i + 1);
    }
    pins[i] = null;
  }
  visit(0);
  return list;
}

export function redivide(values, from, to) {
  const scaled = values.map((v) => (v * to) / from);
  return scaled.every(Number.isInteger) ? scaled : null;
}
