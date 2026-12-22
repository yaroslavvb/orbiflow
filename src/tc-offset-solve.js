// A change to one mirror can force changes to an entire ring of mirrors.
// Solve the linear relations on the other offsets instead of trying n^k settings.
/** The remainder of x by n, from 0 up, for a negative x too. */
export const mod = (x, n) => ((x % n) + n) % n;

// A half cycle stays a half cycle when the divisor changes. Taking the old
// numerator modulo the new divisor can change the delay or erase it entirely.
export function retimeOffsets(values, from, to) {
  const scaled = values.map(v => mod(v, from) * to / from);
  return scaled.every(Number.isInteger) ? scaled : null;
}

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
export function solveOffsets(rows, base, others, n) {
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
