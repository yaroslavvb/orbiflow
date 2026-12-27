// sht.mjs — fields on the ball as numbers of harmonics and as values on a grid, there and back. The harmonics are those of harmonics.js (modes(L)): what half a turn
// about x, y or z leaves as it is. So a grid needs only half of each circle. A product of two fields is right to the last digit up to L where the grid is sized as here.
//
//   const S = sht(63);  S.n: how many numbers;  S.size: how many places (S.nlat circles of S.nlon, half round)
//   S.value(a, f)          the values f of the field with the numbers a
//   S.slope(a, gt, gf)     its slope: along θ, and along φ
//   S.flow(a, vt, vf)      the flow of the stream a: v = r × ∇ψ, along θ and along φ
//   S.numbers(f, a)        the numbers of the field with the values f (what lies beyond L is left out)
//   S.turnOf(vt, vf, a)    the numbers of the stream of the turning part of any tangent field
//   S.ll                   l (l + 1) of each number: ∇²: a[k] → −S.ll[k] a[k]; the vorticity of a stream ψ is ∇²ψ
//   S.third(a)             a made the same under the third turns that change the axes round (the group has them; rounding may lose it)
//   S.mean(f)              the mean of a field over the ball

import { modes, legendre } from '../harmonics.js';

export function gauss(n) {
  const x = new Float64Array(n), w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 60; it++) { let a = 1, b = z; for (let k = 2; k <= n; k++) { const c = ((2 * k - 1) * z * b - (k - 1) * a) / k; a = b; b = c; } dp = (n * (z * b - a)) / (z * z - 1); const d = b / dp; z -= d; if (Math.abs(d) < 1e-15) break; }
    x[i] = z; w[i] = 2 / ((1 - z * z) * dp * dp);
  }
  return { x, w };
}

export function sht(L, { nlat = Math.ceil((3 * L + 2) / 2), nlon = 2 * Math.ceil((3 * L + 2) / 4) } = {}) {
  const list = modes(L), n = list.length, M = Math.floor(L / 2) + 1, { x, w } = gauss(nlat), size = nlat * nlon;
  const P = new Float64Array(nlat * n), Q = new Float64Array(nlat * n), D = new Float64Array(nlat * n), col = new Int32Array(n), odd = new Uint8Array(n), em = new Float64Array(n), ll = new Float64Array(n), sin = new Float64Array(nlat);
  list.forEach(([l, m], k) => { col[k] = m / 2; odd[k] = l % 2; em[k] = m; ll[k] = l * (l + 1); });
  for (let i = 0; i < nlat; i++) { const g = legendre(L, x[i]); sin[i] = Math.sqrt(1 - x[i] * x[i]); for (let k = 0; k < n; k++) { const [l, m] = list[k], q = (l * (l + 1)) / 2 + m; P[i * n + k] = g.P[q]; Q[i * n + k] = m * g.Q[q]; D[i * n + k] = g.D[q]; } }
  // cos mφ and sin mφ at φ = π j / nlon
  const C = new Float64Array(M * nlon), S = new Float64Array(M * nlon);
  for (let m = 0; m < M; m++) for (let j = 0; j < nlon; j++) { const f = (2 * Math.PI * m * j) / nlon; C[m * nlon + j] = Math.cos(f); S[m * nlon + j] = Math.sin(f); }
  const c = new Float64Array(M), s = new Float64Array(M);
  const spread = (f, at) => { for (let j = 0; j < nlon; j++) { let v = 0; for (let m = 0; m < M; m++) v += c[m] * C[m * nlon + j] + s[m] * S[m * nlon + j]; f[at + j] = v; } };
  const gather = (f, at) => { for (let m = 0; m < M; m++) { let p = 0, q = 0; const o = m * nlon; for (let j = 0; j < nlon; j++) { const v = f[at + j]; p += v * C[o + j]; q += v * S[o + j]; } c[m] = p; s[m] = q; } };
  const dA = (i) => (w[i] * 2 * Math.PI) / nlon;

  const self = {
    L, n, nlat, nlon, size, list, x, w, sin, ll, scratch: () => new Float64Array(size), zero: () => new Float64Array(n),
    /** Where the place i of the grid stands. */
    place(i) { const r = Math.floor(i / nlon), f = (Math.PI * (i % nlon)) / nlon; return [sin[r] * Math.cos(f), sin[r] * Math.sin(f), x[r]]; },
    value(a, f = self.scratch()) { for (let i = 0; i < nlat; i++) { c.fill(0); s.fill(0); const o = i * n; for (let k = 0; k < n; k++) (odd[k] ? s : c)[col[k]] += a[k] * P[o + k]; spread(f, i * nlon); } return f; },
    slope(a, gt = self.scratch(), gf = self.scratch()) {
      for (let i = 0; i < nlat; i++) {
        const o = i * n; c.fill(0); s.fill(0); for (let k = 0; k < n; k++) (odd[k] ? s : c)[col[k]] += a[k] * D[o + k]; spread(gt, i * nlon);
        c.fill(0); s.fill(0); for (let k = 0; k < n; k++) if (odd[k]) c[col[k]] += a[k] * Q[o + k]; else s[col[k]] -= a[k] * Q[o + k]; spread(gf, i * nlon);
      }
      return [gt, gf];
    },
    flow(a, vt = self.scratch(), vf = self.scratch()) { self.slope(a, vf, vt); for (let i = 0; i < size; i++) vt[i] = -vt[i]; return [vt, vf]; },
    numbers(f, a = self.zero()) { a.fill(0); for (let i = 0; i < nlat; i++) { gather(f, i * nlon); const g = dA(i), o = i * n; for (let k = 0; k < n; k++) a[k] += g * P[o + k] * (odd[k] ? s : c)[col[k]]; } return a; },
    turnOf(vt, vf, a = self.zero()) {
      a.fill(0);
      for (let i = 0; i < nlat; i++) {
        const g = dA(i), o = i * n; gather(vf, i * nlon); for (let k = 0; k < n; k++) a[k] += g * D[o + k] * (odd[k] ? s : c)[col[k]];
        gather(vt, i * nlon); for (let k = 0; k < n; k++) a[k] += g * Q[o + k] * (odd[k] ? -c[col[k]] : s[col[k]]);
      }
      for (let k = 0; k < n; k++) a[k] /= ll[k];
      return a;
    },
    mean(f) { let t = 0; for (let i = 0; i < nlat; i++) { let r = 0; for (let j = 0; j < nlon; j++) r += f[i * nlon + j]; t += w[i] * r; } return t / (2 * nlon); },
    third(a) {
      if (!self.turns) { // for each l the matrix of the turn (x, y, z) → (y, z, x) between the numbers of that l
        self.turns = new Map(); const at = new Map(); list.forEach(([l], k) => { if (!at.has(l)) at.set(l, []); at.get(l).push(k); });
        const fine = gauss(L + 1), nl = L + 1, tables = Array.from({ length: L + 1 }, () => []);
        for (let i = 0; i < fine.x.length; i++) for (let j = 0; j < nl; j++) {
          const f = (Math.PI * j) / nl, r = Math.sqrt(1 - fine.x[i] ** 2), d = [r * Math.cos(f), r * Math.sin(f), fine.x[i]], e = [d[1], d[2], d[0]], g = (fine.w[i] * 2 * Math.PI) / nl;
          const here = legendre(L, d[2]), there = legendre(L, e[2]), fe = Math.atan2(e[1], e[0]);
          for (const [l, ks] of at) { const p = ks.map((k) => { const m = list[k][1], q = (l * (l + 1)) / 2 + m; return here.P[q] * (l % 2 ? Math.sin(m * f) : Math.cos(m * f)); }), t = ks.map((k) => { const m = list[k][1], q = (l * (l + 1)) / 2 + m; return there.P[q] * (l % 2 ? Math.sin(m * fe) : Math.cos(m * fe)); }); tables[l].push([g, p, t]); }
        }
        for (const [l, ks] of at) { const R = ks.map(() => new Float64Array(ks.length)); for (const [g, p, t] of tables[l]) for (let u = 0; u < ks.length; u++) for (let v = 0; v < ks.length; v++) R[u][v] += g * p[u] * t[v]; self.turns.set(l, { ks, R }); }
      }
      for (const { ks, R } of self.turns.values()) { const was = ks.map((k) => a[k]), one = ks.map((_, u) => was.reduce((t, v, q) => t + R[u][q] * v, 0)), two = ks.map((_, u) => one.reduce((t, v, q) => t + R[u][q] * v, 0)); ks.forEach((k, u) => { a[k] = (was[u] + one[u] + two[u]) / 3; }); }
      return a;
    },
  };
  return self;
}

/** The numbers of the same field at the mirrored moment and the partner's place (a quarter turn about z, which turns time round), for a stream: +1 or −1 of each. */
export const mirrorSigns = (list) => Float64Array.from(list, ([, m]) => (m % 4 ? 1 : -1));
