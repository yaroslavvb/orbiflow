// harmonics.js — a flow on the ball, kept as a few numbers.
//
// A flow that neither gathers nor spreads is turned out of one function on the ball, its stream: v = r × ∇ψ. Of the ball's harmonics
// the stream needs only those that the surface's symmetry leaves. The frame is the cube's: the three axes about which 432 turns by a
// quarter are x, y and z. Half a turn about each of them costs no time, so of cos mφ and sin mφ there are, with m even, the cosines
// where l is even and the sines where l is odd. A quarter turn about z turns time round: v(Rx, t) = −R v(x, −t). So the number that a
// harmonic has goes through a period as sines alone (m = 0, 4, 8 …) or as cosines alone (m = 2, 6, 10 …).
//
// A book is such a flow through one period: { L, N, a: Float32Array(N · count(L)) }, N moments of the period, the harmonics in the order of modes(L).

/** The harmonics of a book, [l, m] in their order: cos mφ where l is even, sin mφ where it is odd. */
export function modes(L) {
  const out = [];
  for (let l = 1; l <= L; l++) for (let m = l % 2 ? 2 : 0; m <= l; m += 2) out.push([l, m]);
  return out;
}

/**
 * The parts in θ of the harmonics up to L at one height z = cos θ, for even m: P (normalised so that P cos mφ and P sin mφ have the mean square 1/4π), P / sin θ for
 * m > 0, and dP/dθ, each at [l (l + 1) / 2 + m].
 */
export function legendre(L, z, out = null) {
  const n = ((L + 1) * (L + 2)) / 2, o = out || { P: new Float64Array(n), Q: new Float64Array(n), D: new Float64Array(n) }, { P, Q, D } = o, s = Math.sqrt(Math.max(0, 1 - z * z)), at = (l, m) => (l * (l + 1)) / 2 + m;
  // (Q = P / sin θ for m ≥ 1 is built beside P, so that the poles need no division)
  let pmm = Math.sqrt(1 / (4 * Math.PI)), qmm = 0;
  for (let m = 0; m <= L; m++) {
    if (m > 0) { qmm = Math.sqrt((2 * m + 1) / (2 * m)) * (m === 1 ? Math.SQRT2 : 1) * pmm; pmm = qmm * s; }
    P[at(m, m)] = pmm; Q[at(m, m)] = m ? qmm : 0;
    if (m < L) { const c = Math.sqrt(2 * m + 3); P[at(m + 1, m)] = c * z * pmm; Q[at(m + 1, m)] = m ? c * z * qmm : 0; }
    for (let l = m + 2; l <= L; l++) {
      const a = Math.sqrt((4 * l * l - 1) / (l * l - m * m)), b = Math.sqrt(((l - 1) * (l - 1) - m * m) / (4 * (l - 1) * (l - 1) - 1));
      P[at(l, m)] = a * (z * P[at(l - 1, m)] - b * P[at(l - 2, m)]);
      if (m) Q[at(l, m)] = a * (z * Q[at(l - 1, m)] - b * Q[at(l - 2, m)]);
    }
  }
  // dP/dθ = m cot θ P − √((l − m)(l + m + 1)) P(l, m + 1), and for m = 0 the latter over √2 for the √2 that m > 0 has in it
  for (let l = 0; l <= L; l++) for (let m = 0; m <= l; m++) {
    const next = m < l ? Math.sqrt((l - m) * (l + m + 1)) * P[at(l, m + 1)] * (m === 0 ? Math.SQRT1_2 : 1) : 0;
    D[at(l, m)] = (m ? m * z * Q[at(l, m)] : 0) - next;
  }
  return o;
}

const grids = new WeakMap();
/** The parts in θ at all heights of a grid, worked out once. */
function onGrid(L, x) {
  let g = grids.get(x);
  if (!g || g.L !== L) grids.set(x, g = { L, rows: Array.from(x, (z) => legendre(L, z)) });
  return g.rows;
}

/** The flow of the harmonics' numbers `a` (count(L) of them, from `at` on) at the place d of the ball. */
export function flowAt(L, a, at, d) {
  const { Q, D } = legendre(L, d[2]), rho = Math.hypot(d[0], d[1]), cf = rho > 1e-12 ? d[0] / rho : 1, sf = rho > 1e-12 ? d[1] / rho : 0;
  let vt = 0, vf = 0, k = at;
  for (let l = 1; l <= L; l++) for (let m = l % 2 ? 2 : 0; m <= l; m += 2) {
    const i = (l * (l + 1)) / 2 + m, f = m * Math.atan2(sf, cf), c = Math.cos(f), s = Math.sin(f), x = a[k++];
    if (l % 2) { vf += x * D[i] * s; vt -= x * m * Q[i] * c; } else { vf += x * D[i] * c; vt += x * m * Q[i] * s; }
  }
  // (θ̂ = (cos θ cos φ, cos θ sin φ, −sin θ), φ̂ = (−sin φ, cos φ, 0))
  return [vt * d[2] * cf - vf * sf, vt * d[2] * sf + vf * cf, -vt * rho];
}

/** The numbers of a flow given at the nodes of a Gauss-Legendre grid: x and w its heights and their weights, nlon places to a circle, v(i, j) the flow there. */
export function project(L, x, w, nlon, v) {
  const list = modes(L), a = new Float64Array(list.length), M = Math.floor(L / 2), rows = onGrid(L, x);
  for (let i = 0; i < x.length; i++) {
    const z = x[i], s = Math.sqrt(1 - z * z), { Q, D } = rows[i], tc = new Float64Array(M + 1), ts = new Float64Array(M + 1), fc = new Float64Array(M + 1), fs = new Float64Array(M + 1);
    for (let j = 0; j < nlon; j++) {
      const f = (2 * Math.PI * j) / nlon, c = Math.cos(f), sn = Math.sin(f), [vx, vy, vz] = v(i, j), vt = z * c * vx + z * sn * vy - s * vz, vf = -sn * vx + c * vy, c2 = Math.cos(2 * f), s2 = Math.sin(2 * f);
      let C = 1, S = 0;
      for (let k = 0; k <= M; k++) { tc[k] += vt * C; ts[k] += vt * S; fc[k] += vf * C; fs[k] += vf * S; const t = C * c2 - S * s2; S = S * c2 + C * s2; C = t; }
    }
    const g = (w[i] * 2 * Math.PI) / nlon;
    for (let n = 0; n < list.length; n++) { const [l, m] = list[n], k = m / 2, q = (l * (l + 1)) / 2 + m; a[n] += (g / (l * (l + 1))) * (l % 2 ? D[q] * fs[k] - m * Q[q] * tc[k] : D[q] * fc[k] + m * Q[q] * ts[k]); }
  }
  return a;
}
