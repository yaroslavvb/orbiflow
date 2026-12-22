// heat-core.js — why a fluid cannot be run backwards, in two small models, for the figure "heat" and for code/sims.mjs.
// Pure: no DOM, importable from Node. These are two small models made for the page, worked out first by a
// separate script and checked against it in selfCheck(); they are not the app: its own fluid is in src/fluid-gl-step.js.
//
// A. The heat equation on a ring of length 1 (u_t = κ u_xx, κ = 1e-3, N = 128 cells, a step of dt = 0.005). A sharp
//    drop of ink spreads for 200 steps (t = 1), and every step is kept: that is the film. Then two ways back:
//    (a) solve the equation backwards, u_t = −κ u_xx, by explicit steps u ← u − r (u_{j−1} − 2 u_j + u_{j+1}),
//        r = κ dt / h², from the spread state, with an error of a given size added to every cell (a fixed stream of
//        random signs). The forward steps here are implicit ((1 − r Δ) u_new = u_old), so that in exact arithmetic
//        each step back undoes one step forward exactly: the backward solve would land on the film. It does not:
//        the finest wiggle (−1)^j grows by 1 + 4r = 1.3277 a step, so an error of 1e-16 (round-off) is as large as
//        the drop itself after 130 steps (the separate working's count), and the solve never gets back.
//    (b) play the kept film backwards: exact, at every step.
//    The same in Fourier (the separate working): run back for t = 1, mode k is multiplied by
//    e^{ν (2π k)² t}; the top mode of N = 16, 32, 64, 128 by 12.5, 2.45e4, 3.60e17, 1.69e70 (topModeFactor), and data
//    exact to double precision come back off by 3.4e-15, 9.8e-12, 43.5 and 2.1e54 (fourierTable reworks them).
// B. A symmetric push gives an asymmetric response ("the shark fin"): u' = −γ u + p(t), p a periodic pulse symmetric
//    about t₀ = 0 (a Gaussian of width 0.04, period 1, 400 samples). Harmonic j of the response is p's harmonic times
//    1/(γ + i j ω), so it is symmetric about its own instant t₀ + arctan(j ω / γ)/(j ω): at γ = 1, 0.2249, 0.1187 and
//    0.0490 of the period for j = 1, 2, 5. The sum is symmetric about none: its best mirror t ↦ τ′ − t still misses
//    it by 0.835 of its size (mean removed) at γ = 1 (sharkFin, the same sums as sharkfin.mjs).

const PI = Math.PI;

// ------------------------------------------------------------------------------------------------------------------
// A. the heat equation on a ring

/** The ring of the figure: N cells of h = 1/N, κ, the step, how many steps forwards, and the drop's half-width. */
export const RING = Object.freeze({ N: 128, kappa: 1e-3, dt: 0.005, steps: 200, half: 0.05 });
/** r = κ dt / h²: 0.08192 for the ring above. */
export const stepRatio = (c = RING) => c.kappa * c.dt * c.N * c.N;
/** How much one explicit step of the backward equation multiplies the finest wiggle (−1)^j by: 1 + 4r = 1.32768. */
export const wiggleGrowth = (c = RING) => 1 + 4 * stepRatio(c);
/** Steps for an error of `size` lying wholly in the finest wiggle to grow to 1: ⌈ln(1/size) / ln(1 + 4r)⌉ (130 at 1e-16). */
export const wiggleSteps = (size, c = RING) => Math.ceil(Math.log(1 / size) / Math.log(wiggleGrowth(c)));
/** The backward factor of the top mode k = N/2 of a ring of length 1 run back for the time t: e^{ν (2π k)² t}. */
export const topModeFactor = (N, nu = 1e-3, t = 1) => Math.exp(nu * (2 * PI * (N / 2)) ** 2 * t);

/** The sharp drop: 1 on the cells whose centres lie within `half` of the ring's middle, 0 elsewhere. */
export function drop(c = RING) {
  const u = new Float64Array(c.N);
  for (let j = 0; j < c.N; j++) if (Math.abs((j + 0.5) / c.N - 0.5) < c.half) u[j] = 1;
  return u;
}

/**
 * One implicit step forwards: solve (1 + 2r) x_j − r (x_{j−1} + x_{j+1}) = b_j on the ring (a cyclic tridiagonal
 * system: the Thomas algorithm with the Sherman–Morrison correction for the two corners).
 */
function implicitStep(b, r, work) {
  const N = b.length, { cp, x, z } = work, diag = 1 + 2 * r, off = -r;
  // A = tridiag(off, diag, off) + corners off; write A = T + u vᵀ with u = (γ, 0, …, 0, off), v = (1, 0, …, 0, off/γ)
  const gamma = -diag;
  const solve = (rhs, out) => {
    // tridiagonal with the first and last diagonals changed: diag − γ and diag − off·off/γ
    let beta = diag - gamma;
    out[0] = rhs[0] / beta;
    for (let j = 1; j < N; j++) {
      cp[j] = off / beta;
      const dj = j === N - 1 ? diag - (off * off) / gamma : diag;
      beta = dj - off * cp[j];
      out[j] = (rhs[j] - off * out[j - 1]) / beta;
    }
    for (let j = N - 2; j >= 0; j--) out[j] -= cp[j + 1] * out[j + 1];
  };
  solve(b, x);
  const u = work.u;
  u.fill(0); u[0] = gamma; u[N - 1] = off;
  solve(u, z);
  const fact = (x[0] + (off * x[N - 1]) / gamma) / (1 + z[0] + (off * z[N - 1]) / gamma);
  const out = new Float64Array(N);
  for (let j = 0; j < N; j++) out[j] = x[j] - fact * z[j];
  return out;
}

/** One explicit step of the backward equation u_t = −κ u_xx: u ← u − r Δu. */
function backStep(u, r) {
  const N = u.length, out = new Float64Array(N);
  for (let j = 0; j < N; j++) out[j] = u[j] - r * (u[(j - 1 + N) % N] - 2 * u[j] + u[(j + 1) % N]);
  return out;
}

/** The film: the drop and every state after it, film[0] … film[steps], by implicit steps forwards. */
export function film(c = RING) {
  const r = stepRatio(c), work = { cp: new Float64Array(c.N), x: new Float64Array(c.N), z: new Float64Array(c.N), u: new Float64Array(c.N) };
  const out = [drop(c)];
  for (let n = 0; n < c.steps; n++) out.push(implicitStep(out[n], r, work));
  return out;
}

/** A fixed stream of random signs (a linear congruential generator), so that every run adds the same error. */
function signs(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s & 0x80000000 ? -1 : 1; };
}

/**
 * The equation solved backwards from the film's last state, with `noise` added to every cell (a random sign each):
 * back[n] is the state after n steps back, which should be film[steps − n]. err[n] = max_j |back[n] − film[steps − n]|;
 * blowUp is the first n at which err reaches `range` (the drop's own height, 1), or −1. size[n] = max_j |back[n]|.
 */
export function solveBack(frames, noise = 0, c = RING, { seed = 20261221, range = 1 } = {}) {
  const r = stepRatio(c), n0 = frames.length - 1, sign = signs(seed);
  let u = Float64Array.from(frames[n0], (x) => x + noise * sign());
  const back = [u], err = [], size = [];
  let blowUp = -1;
  for (let n = 0; n <= n0; n++) {
    if (n > 0) { u = backStep(u, r); back.push(u); }
    const want = frames[n0 - n];
    let e = 0, m = 0;
    for (let j = 0; j < u.length; j++) { e = Math.max(e, Math.abs(u[j] - want[j])); m = Math.max(m, Math.abs(u[j])); }
    err.push(e); size.push(m);
    if (blowUp < 0 && e >= range) blowUp = n;
  }
  return { back, err, size, blowUp };
}

/** The noise levels of the figure's slider: none (round-off alone), then 1e-16 … 1e-3. */
export const NOISES = Object.freeze([0, 1e-16, 1e-15, 1e-14, 1e-13, 1e-12, 1e-11, 1e-10, 1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3]);

/** For each noise level: the step back at which the error is as large as the drop, simulated and as the finest wiggle alone would give it. */
export function blowUpTable(c = RING) {
  const frames = film(c);
  return NOISES.map((noise) => {
    const { blowUp, err } = solveBack(frames, noise, c);
    return { noise, steps: blowUp, time: blowUp >= 0 ? blowUp * c.dt : null, wiggle: noise > 0 ? wiggleSteps(noise, c) : null, endError: err[err.length - 1] };
  });
}

// the exact Fourier version (physics.mjs (a), the same arithmetic: an O(N²) DFT and the same stream of noise)
function dft(re, im, inverse = false) {
  const N = re.length, R = new Float64Array(N), I = new Float64Array(N), sg = inverse ? 1 : -1;
  for (let k = 0; k < N; k++) {
    let sr = 0, si = 0;
    for (let j = 0; j < N; j++) { const a = (sg * 2 * PI * k * j) / N, cs = Math.cos(a), sn = Math.sin(a); sr += re[j] * cs - im[j] * sn; si += re[j] * sn + im[j] * cs; }
    R[k] = inverse ? sr / N : sr; I[k] = inverse ? si / N : si;
  }
  return [R, I];
}
const wave = (k, N) => (k <= N / 2 ? k : k - N);

/**
 * The separate working's table: a Gaussian of width 0.05 on a ring of length 1, ν = 1e-3, run forwards to t = 1 and back
 * exactly in Fourier. For each N: the top mode's factor back, and the largest error coming back from u(1) as double
 * precision holds it, and with 1e-10 of noise added. (43.5 at N = 64: data good to round-off, and the answer is off by
 * 43 times the drop's height.)
 */
export function fourierTable(Ns = [16, 32, 64, 128, 256], nu = 1e-3, t = 1) {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  return Ns.map((N) => {
    const x = Array.from({ length: N }, (_, j) => j / N), u0 = x.map((s) => Math.exp(-((s - 0.5) ** 2) / (2 * 0.05 ** 2)));
    const [R, I] = dft(u0, new Float64Array(N));
    const fwd = (k) => Math.exp(-nu * (2 * PI * wave(k, N)) ** 2 * t);
    const [ur] = dft(R.map((r, k) => r * fwd(k)), I.map((i, k) => i * fwd(k)), true);
    const back = (data) => { const [Rb, Ib] = dft(data, new Float64Array(N)); const [b] = dft(Rb.map((r, k) => r / fwd(k)), Ib.map((i, k) => i / fwd(k)), true); return b; };
    const err = (b) => Math.max(...b.map((v, j) => Math.abs(v - u0[j])));
    const exact = back(Array.from(ur)), noisy = back(Array.from(ur, (v) => v + 1e-10 * rnd()));
    return { N, backFactor: 1 / fwd(N / 2), errExact: err(exact), errNoisy: err(noisy) };
  });
}

// ------------------------------------------------------------------------------------------------------------------
// B. the shark fin

/** The push of panel B: T = 1, 400 samples, a Gaussian pulse of width 0.04 about t₀ = 0 (sharkfin.mjs). */
export const FIN = Object.freeze({ M: 400, width: 0.04, t0: 0, T: 1 });
/** The γ of the figure's slider: from 0.25 to 16 (the separate working's table has 0.25, 1, 4 and 16). */
export const GAMMAS = Object.freeze({ min: 0.25, max: 16 });

/** The instant about which harmonic j of the response is symmetric: t₀ + arctan(j ω / γ) / (j ω). */
export const harmonicCentre = (j, gamma, f = FIN) => { const w = (2 * PI) / f.T; return f.t0 + Math.atan((j * w) / gamma) / (j * w); };

const finCache = new Map();
function finSpectrum(f) {
  const key = `${f.M}|${f.width}|${f.t0}|${f.T}`;
  if (finCache.has(key)) return finCache.get(key);
  const { M, width, t0 } = f, per = (y) => y - Math.round(y);
  const p = Array.from({ length: M }, (_, n) => Math.exp(-(per(n / M - t0) ** 2) / (2 * width * width)));
  const js = [], res = [], ims = [];
  for (let j = -M / 2 + 1; j <= M / 2; j++) {
    let re = 0, im = 0;
    for (let n = 0; n < M; n++) { const a = (-2 * PI * j * n) / M; re += p[n] * Math.cos(a); im += p[n] * Math.sin(a); }
    js.push(j); res.push(re / M); ims.push(im / M);
  }
  const cos = new Float64Array(M), sin = new Float64Array(M);
  for (let i = 0; i < M; i++) { cos[i] = Math.cos((2 * PI * i) / M); sin[i] = Math.sin((2 * PI * i) / M); }
  const out = { p, js, res, ims, cos, sin };
  finCache.set(key, out);
  return out;
}

/**
 * The periodic response of u' = −γ u + p(t) at the 400 samples, exact for each harmonic, and how symmetric it is:
 *   { t, p, u, mean, harmonics: [{ j, at }], best: { err, tauPrime, axes: [τ′/2, τ′/2 + T/2] }, peak, max, min }.
 * best.err is the smallest over τ′ (on the samples) of |u_c(t) − u_c(τ′ − t)| / |u_c|, u_c the response less its mean.
 */
export function sharkFin(gamma, f = FIN) {
  const { M, T } = f, w = (2 * PI) / T, { p, js, res, ims, cos, sin } = finSpectrum(f);
  const u = new Float64Array(M);
  for (let q = 0; q < js.length; q++) {
    const j = js[q], re = res[q], im = ims[q];
    const den = gamma * gamma + (j * w) ** 2, rr = (re * gamma + im * j * w) / den, ri = (im * gamma - re * j * w) / den;
    // (the angle 2π j n / M, as a place in the table: j n mod M, counted up step by step)
    const step = ((j % M) + M) % M;
    for (let n = 0, i = 0; n < M; n++) { u[n] += rr * cos[i] - ri * sin[i]; i += step; if (i >= M) i -= M; }
  }
  let mean = 0;
  for (let n = 0; n < M; n++) mean += u[n] / M;
  const uc = Float64Array.from(u, (y) => y - mean);
  let nn = 0;
  for (let n = 0; n < M; n++) nn += uc[n] * uc[n];
  const nrm = Math.sqrt(nn);
  let best = Infinity, at = 0;
  for (let s = 0; s < M; s++) {
    let e = 0;
    for (let n = 0, k = s; n < M; n++) { const d = uc[n] - uc[k]; e += d * d; k -= 1; if (k < 0) k += M; }
    if (e < best) { best = e; at = s; }
  }
  let max = -Infinity, min = Infinity, peakAt = 0;
  for (let n = 0; n < M; n++) { if (u[n] > max) { max = u[n]; peakAt = n; } if (u[n] < min) min = u[n]; }
  const tauPrime = (at / M) * T;
  return {
    gamma, t: Array.from({ length: M }, (_, n) => (n / M) * T), p, u, mean,
    harmonics: [1, 2, 5].map((j) => ({ j, at: harmonicCentre(j, gamma, f) })),
    best: { err: Math.sqrt(best) / nrm, tauPrime, axes: [tauPrime / 2, tauPrime / 2 + T / 2] },
    peak: (peakAt / M) * T, max, min,
  };
}

/** The separate working's shark-fin table, worked again: γ = 0.25, 1, 4, 16. */
export function finTable(gammas = [0.25, 1, 4, 16]) {
  return gammas.map((g) => { const s = sharkFin(g); return { gamma: g, h1: s.harmonics[0].at, h2: s.harmonics[1].at, h5: s.harmonics[2].at, peak: s.peak, err: s.best.err, tauPrime: s.best.tauPrime }; });
}

/** These models' numbers against the separate working's, written in below. Returns { ok, lines }. */
export function selfCheck() {
  const lines = [];
  let ok = true;
  const near = (name, got, want, tol) => {
    const good = Math.abs(got - want) <= tol;
    ok = ok && good;
    lines.push(`${good ? 'ok  ' : 'FAIL'} ${name}: ${got} (separate working: ${want} ± ${tol})`);
  };
  near('r = κ dt / h²', stepRatio(), 0.0819, 5e-5);
  near('the finest wiggle grows a step', wiggleGrowth(), 1.3277, 5e-5);
  near('steps for 1e-16 to reach 1', wiggleSteps(1e-16), 130, 0);
  for (const [N, want, rel] of [[16, 12.5, 0.01], [32, 2.45e4, 0.005], [64, 3.60e17, 0.005], [128, 1.69e70, 0.005]]) {
    const got = topModeFactor(N);
    near(`top mode's factor back, N = ${N} (relative)`, got / want, 1, rel);
  }
  const ft = fourierTable([16, 32, 64, 128]);
  for (const [row, want, rel] of [[ft[0], 3.4e-15, 0.02], [ft[1], 9.8e-12, 0.01], [ft[2], 43.5, 0.002], [ft[3], 2.1e54, 0.03]]) {
    near(`error back from double-precision u(1), N = ${row.N} (relative)`, row.errExact / want, 1, rel);
  }
  for (const [g, h1, h2, h5, err] of [[0.25, 0.2437, 0.1234, 0.0497, 0.845], [1, 0.2249, 0.1187, 0.0490, 0.835], [4, 0.1598, 0.1005, 0.0460, 0.701], [16, 0.0596, 0.0530, 0.0350, 0.245]]) {
    const s = sharkFin(g);
    near(`γ = ${g}: harmonic 1 centre`, s.harmonics[0].at, h1, 5e-5);
    near(`γ = ${g}: harmonic 2 centre`, s.harmonics[1].at, h2, 5e-5);
    near(`γ = ${g}: harmonic 5 centre`, s.harmonics[2].at, h5, 5e-5);
    near(`γ = ${g}: best symmetry error`, s.best.err, err, 5e-4);
  }
  near('γ = 1: the response peaks at', sharkFin(1).peak, 0.0775, 1e-9);
  near('γ = 1: best mirror τ′', sharkFin(1).best.tauPrime, 0.42, 1e-9);
  return { ok, lines };
}
