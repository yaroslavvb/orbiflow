#!/usr/bin/env node
// heat-back.mjs — a model written for this page: why a film of a fluid cannot be made by running the fluid backwards.
// Exact in Fourier on a ring of length 1 (a plain discrete Fourier transform, no time steps): a smooth drop spreading
// at κ = 1e−3 (the ink's rate, as the page names it), run to t = 1 and back on grids of 16 to 128 cells, once from the
// data as double precision holds them and once with an error of up to 5e−11 either way added (seeded, so the same on
// every machine); Hadamard's example; and a film of advection–diffusion played backwards, set against the forward law
// and the anti-diffusion law.
// Nothing here comes from the app: it is the physics the page's heat section states.
//
//   node docs/reports/time-reversal/code/models/heat-back.mjs [--check | --write]      (about a second)
import { model, sci, fix, lcg } from './lib.mjs';

const PI = Math.PI;
/** A plain complex discrete Fourier transform (N ≤ 128 here, so N² is nothing). */
function dft(re, im, inverse = false) {
  const N = re.length, R = new Float64Array(N), I = new Float64Array(N), sg = inverse ? 1 : -1;
  for (let k = 0; k < N; k++) {
    let sr = 0, si = 0;
    for (let j = 0; j < N; j++) {
      const a = (sg * 2 * PI * k * j) / N, c = Math.cos(a), s = Math.sin(a);
      sr += re[j] * c - im[j] * s; si += re[j] * s + im[j] * c;
    }
    R[k] = inverse ? sr / N : sr; I[k] = inverse ? si / N : si;
  }
  return [R, I];
}
const wave = (k, N) => (k <= N / 2 ? k : k - N);   // the signed wavenumber, cycles per unit length

await model('heat-back', 'running the heat equation backwards, exact in Fourier (a model written for this page)', (put, note) => {
  const kappa = 1e-3, t = 1, rnd = lcg(7);
  const factor = { 16: (x) => x.toPrecision(3) }, err = { 64: (x) => fix(x, 1), 128: (x) => sci(x, 0) };
  for (const N of [16, 32, 64, 128]) {
    const u0 = Array.from({ length: N }, (_, j) => Math.exp(-((j / N - 0.5) ** 2) / (2 * 0.05 ** 2)));   // height 1
    const [R, I] = dft(u0, new Float64Array(N));
    const fwd = (k) => Math.exp(-kappa * (2 * PI * wave(k, N)) ** 2 * t);
    const [u1] = dft(R.map((r, k) => r * fwd(k)), I.map((i, k) => i * fwd(k)), true);   // u(x, 1)
    const back = (data) => {
      const [Rb, Ib] = dft(data, new Float64Array(N));
      return dft(Rb.map((r, k) => r / fwd(k)), Ib.map((i, k) => i / fwd(k)), true)[0];
    };
    const miss = (b) => Math.max(...b.map((v, j) => Math.abs(v - u0[j])));
    const exact = miss(back(Array.from(u1))), noisy = miss(back(Array.from(u1, (v) => v + 1e-10 * (rnd() - 0.5))));
    const top = 1 / fwd(N / 2);
    put(`factor${N}`, (factor[N] || ((x) => sci(x, 2)))(top), `grid ${N}: the top mode's (k = ${N / 2}) factor going back from t = 1, e^{κ(πN)²}`);
    put(`exact${N}`, (err[N] || ((x) => sci(x, 1)))(exact), `grid ${N}: the largest error going back from u(1) as double precision holds it (the drop is 1 high)`);
    put(`noisy${N}`, sci(noisy, 1), `grid ${N}: the same with a seeded error of up to 5e−11 either way added to u(1)`);
    if (N === 64) put('times64', String(Math.floor(exact)), 'grid 64: the error back from exact data is more than this many drop heights');
    if (N === 128) note(`grid 128's error from exact data is ${exact.toExponential(3)}: round-off times 1.7e70, so only its first figure is quoted`);
  }
  const had = [5, 10, 20, 40, 80].map((n) => Math.exp(kappa * (2 * PI * n) ** 2) / n);
  put('hadamard', had.map((x) => (x < 100 ? x.toPrecision(3) : sci(x, 1))).join(', '),
    'Hadamard\'s data sin(2πnx)/n for n = 5, 10, 20, 40, 80: their size run back for a time of 1, e^{κ(2πn)²}/n');

  // a film of advection–diffusion (v = 0.5, κ = 2e−3) played backwards, read at s = 0.3 of a film of length τ = 1
  const N = 128, v = 0.5, kap = 2e-3, tau = 1, s = 0.3;
  const c0 = Array.from({ length: N }, (_, j) => Math.exp(-((j / N - 0.3) ** 2) / (2 * 0.03 ** 2)));
  const [R0, I0] = dft(c0, new Float64Array(N));
  const at = (time, d) => {   // the field's derivative d (t, x or xx) at a time, exact in Fourier
    const R = new Float64Array(N), I = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      const q = 2 * PI * wave(k, N), damp = Math.exp(-kap * q * q * time), ph = -v * q * time;
      const re = (R0[k] * Math.cos(ph) - I0[k] * Math.sin(ph)) * damp, im = (R0[k] * Math.sin(ph) + I0[k] * Math.cos(ph)) * damp;
      const [fr, fi] = d === 'x' ? [0, q] : d === 'xx' ? [-q * q, 0] : [-kap * q * q, -v * q];
      R[k] = re * fr - im * fi; I[k] = re * fi + im * fr;
    }
    return dft(R, I, true)[0];
  };
  const ct = at(tau - s, 't'), cx = at(tau - s, 'x'), cxx = at(tau - s, 'xx');
  const rms = (a) => Math.sqrt(a.reduce((p, y) => p + y * y, 0) / a.length);
  // the film r(x, s) = c(x, τ − s): r_s = −c_t, r_x = c_x, r_xx = c_xx
  const forward = rms(ct.map((y, j) => -y - v * cx[j] - kap * cxx[j]));   // the forward law, flow turned round
  const anti = rms(ct.map((y, j) => -y - v * cx[j] + kap * cxx[j]));      // the same with diffusion run backwards
  put('film.forward', fix(forward, 4), 'the film played backwards: how far it misses the forward law (root mean square)');
  note(`twice κ|c_xx| is ${fix(2 * kap * rms(cxx), 4)}: the miss is the diffusion term counted twice`);
  put('film.anti', anti < 1e-15 ? sci(1e-15, 0) : sci(anti, 1), `the same film against the anti-diffusion law: under this (it is ${anti.toExponential(2)}, round-off)`);
});
