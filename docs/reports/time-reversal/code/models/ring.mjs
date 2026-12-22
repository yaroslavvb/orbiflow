#!/usr/bin/env node
// ring.mjs — a model written for this page: the app's method in one dimension. Ink on a ring of length 1 is carried at
// v = 0.5, spreads with κ = 1e−3 and fades with friction γ = 1, fed by a jet that pulses once a period (T = 1); upwind
// steps for the flow, central ones for the spread, 128 cells and 200 steps a period unless said otherwise.
//   1  the period map is a contraction: two periods apart, the ink's change shrinks by e^{−γT} at least;
//   2  the page's method: the half x > 0 runs forwards, the half x < 0 shows its film read backwards, mirrored
//      (the law c(x, t) = c(−x, τ − t) with τ = 0); how fast it settles, how slowly it then goes on settling, and how
//      well the law then holds;
//   3  the two seams under refinement: at x = 0 the flow leaves the wall into the forward half, at x = 1/2 it runs into
//      it; the jump in time of the trace beside each, on grids of 64 to 512 cells.
// Nothing here comes from the app.
//
//   node docs/reports/time-reversal/code/models/ring.mjs [--check | --write]      (under a second)
import { model, sci, fix } from './lib.mjs';

const per = (y) => y - Math.round(y);
const pulse = (t) => Math.exp(-(per(t - 0.1) ** 2) / (2 * 0.04 ** 2));
const nozzle = (x) => Math.exp(-(per(x - 0.1) ** 2) / (2 * 0.02 ** 2));
/** One explicit step: upwind flow (v > 0), central spread, friction, a source; cell j sits at x = (j + 1/2)/N − 1/2. */
function stepper(N, M, { v = 0.5, kap = 1e-3, gam = 1, source }) {
  const dt = 1 / M, a = v * dt * N, d = kap * dt * N * N;
  return (c, t) => {
    const nx = new Float64Array(N);
    for (let j = 0; j < N; j++) {
      const l = c[(j - 1 + N) % N], r = c[(j + 1) % N], x = (j + 0.5) / N - 0.5;
      nx[j] = c[j] - a * (c[j] - l) + d * (l - 2 * c[j] + r) - gam * dt * c[j] + dt * source(x, t);
    }
    return nx;
  };
}
const forwardJet = (x, t) => (x > 0 ? 10 * nozzle(x) * pulse(t) : 0);

/** The method: from the second period on, each step the half x < 0 is the mirror of the newest kept picture of time −t. */
function method(N, M, periods) {
  const step = stepper(N, M, { source: forwardJet }), kept = [];
  let c = new Float64Array(N);
  const change = [];
  for (let p = 0; p < periods; p++) {
    let most = 0;
    for (let n = p * M; n < (p + 1) * M; n++) {
      if (n >= M) {
        const lag = ((2 * n) % M + M) % M, from = lag === 0 ? c : kept[n - lag], f = Float64Array.from(c);
        for (let j = 0; j < N / 2; j++) f[j] = from[N - 1 - j];
        c = f;
      }
      kept[n] = c;
      const nx = step(c, n / M);
      if (p > 0) for (let j = N / 2; j < N; j++) most = Math.max(most, Math.abs(nx[j] - kept[n + 1 - M][j]));
      c = nx;
    }
    if (p > 0) change.push(most);
  }
  return { kept, change };
}

await model('ring', 'the method in one dimension, and its two seams (a model written for this page)', (put, note) => {
  // 1. two runs of the plain fluid apart: the change over a period, period by period
  {
    const N = 128, M = 200, step = stepper(N, M, { source: (x, t) => 10 * nozzle(x) * pulse(t) });
    let c = new Float64Array(N);
    const d = [];
    for (let p = 0; p < 12; p++) {
      const start = c;
      for (let n = 0; n < M; n++) c = step(c, (p * M + n) / M);
      d.push(Math.max(...c.map((y, j) => Math.abs(y - start[j]))));
    }
    const ratios = d.slice(1).map((x, i) => x / d[i]);
    note(`the change over periods 1 to 12: ${d.map((x) => x.toExponential(2)).join(' ')}`);
    put('contract.ratio', fix(ratios[ratios.length - 1], 4), 'the plain fluid (γ = 1): how much the change shrinks over the twelfth period');
    put('contract.bound', fix(Math.exp(-1), 4), 'the bound the theory gives, e^{−γT} with γT = 1');
  }
  // 2. the method, 14 periods
  {
    const N = 128, M = 200, periods = 14, { kept, change } = method(N, M, periods);
    put('method.first', change.slice(1, 5).map((x) => sci(x, 1)).join(', '), 'the forward half\'s largest change over a period, periods 3 to 6: the settling');
    note(`and then, periods 7 to 14: ${change.slice(5).map((x) => x.toExponential(2)).join(' ')} (slowly)`);
    const tail = change.slice(5), lost = tail.slice(1).map((x, i) => 100 * (1 - x / tail[i]));   // periods 7 to 14
    put('method.period7', sci(tail[0], 1), 'the same change in period 7');
    put('method.period14', sci(tail[tail.length - 1], 1), 'and in period 14');
    put('method.tailRate', `${Math.round(Math.min(...lost))} to ${Math.round(Math.max(...lost))}`, `over periods 7 to 14, the share each period takes off the change, in per cent, least to most (${lost.map((x) => x.toFixed(1)).join(', ')})`);
    const last = (periods - 1) * M;
    let miss = 0, most = 0;
    for (let n = last; n < last + M; n++) {
      const want = kept[last + (((-n) % M) + M) % M];   // the forward half at time −t, in the same period
      for (let j = 0; j < N / 2; j++) { miss = Math.max(miss, Math.abs(kept[n][j] - want[N - 1 - j])); most = Math.max(most, Math.abs(kept[n][j])); }
    }
    put('method.law', sci(miss, 1), 'over the last period, the largest miss of the law c(x, t) = c(−x, −t) on the film\'s half');
    put('method.ink', fix(most, 3), 'the most ink anywhere on that half, for scale');
  }
  // 3. the seams under refinement, 8 periods
  const inflow = [], outflow = [];
  for (const [N, M] of [[64, 100], [128, 200], [256, 400], [512, 1000]]) {
    const { kept } = method(N, M, 8), last = 7 * M;
    let at0 = 0, atHalf = 0;
    for (let n = last; n < last + M; n++) {
      const m = last + (((-n) % M) + M) % M;
      at0 = Math.max(at0, Math.abs(kept[n][N / 2] - kept[m][N / 2]));        // the forward cell beside x = 0
      atHalf = Math.max(atHalf, Math.abs(kept[n][N - 1] - kept[m][N - 1]));  // the forward cell beside x = 1/2
    }
    inflow.push(at0); outflow.push(atHalf);
  }
  put('seam.inflow', inflow.map((x) => sci(x, 1)).join(', '), 'beside x = 0, where the flow leaves the wall into the forward half: the trace\'s jump in time on 64, 128, 256, 512 cells');
  put('seam.outflow', outflow.map((x) => fix(x, 3)).join(', '), 'beside x = 1/2, where the flow runs into the wall: the same jump on the same grids');
});
