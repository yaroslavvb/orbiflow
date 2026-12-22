#!/usr/bin/env node
// heat-check.mjs — the numbers of the figure "heat" (code/figs/heat-core.js), worked again and set against a separate
// working of the same models:
//
//   1. the ring: r = κ dt / h², the factor by which one step back grows the finest wiggle, and the steps an error of
//      1e-16 lying wholly in that wiggle takes to be as large as the drop (130);
//   2. the exact Fourier way back: the top mode's factor, and the error coming back from u(1) as double precision holds
//      it, for N = 16, 32, 64, 128;
//   3. for each size of added error: the step back at which the solve's error is as large as the drop (the figure's
//      table), against the finest wiggle's count;
//   4. the shark fin: the moments about which harmonics 1, 2 and 5 are symmetric, and the best mirror's miss, for
//      γ = 0.25, 1, 4, 16.
//
//   node docs/reports/time-reversal/code/heat-check.mjs     (about a second; exit 1 on any failure)
import * as H from './figs/heat-core.js';

const t0 = Date.now();
const { ok, lines } = H.selfCheck();
for (const l of lines) console.log(l);

console.log('\nthe solve backwards, from the film\'s last picture with an added error (N = 128, 200 steps of 0.005 each way):');
console.log('  added error   steps to be as large as the drop   at t   the finest wiggle alone   error after 200 steps');
let mono = true, last = Infinity;
for (const r of H.blowUpTable()) {
  console.log(`  ${(r.noise ? r.noise.toExponential(0) : 'none').padEnd(12)}  ${String(r.steps).padStart(5)}${' '.repeat(31)}${r.time == null ? '  –  ' : (1 - r.time).toFixed(3)}  ${String(r.wiggle ?? '–').padStart(8)}${' '.repeat(18)}${r.endError.toExponential(3)}`);
  if (r.noise > 0) { mono = mono && r.steps <= last; last = r.steps; }
}
const okMono = mono;
console.log(`${okMono ? 'ok  ' : 'FAIL'} a larger error never takes more steps to blow up`);

console.log('\nthe shark fin (T = 1, the push about t = 0):');
for (const r of H.finTable([0.25, 0.5, 1, 2, 4, 8, 16])) {
  console.log(`  γ = ${String(r.gamma).padEnd(5)} harmonics 1, 2, 5 symmetric about ${r.h1.toFixed(4)}, ${r.h2.toFixed(4)}, ${r.h5.toFixed(4)}; best mirror misses by ${r.err.toFixed(4)} (τ′ = ${r.tauPrime})`);
}
console.log(`\n${ok && okMono ? 'all ok' : 'FAILED'} (${Date.now() - t0} ms)`);
process.exit(ok && okMono ? 0 : 1);
