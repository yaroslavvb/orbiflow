#!/usr/bin/env node
// seam-check.mjs — the figure "seam" (code/figs/seam-core.js) against the app's own src/, read from this worktree:
// turnShare, turnVis, the shader's mark, turnOverOf, turnZone and turnReach on a grid; the shader's text; 442's depth,
// zone and reach laid out by the real code; then the numbers the page may quote: the colour on the seam, where the
// film's flow is all there is, the law's gap for g = 1, 0.9, 0.75, 0.5, 0.25 and 0, and the hard mark's step.
//
//   node docs/reports/time-reversal/code/seam-check.mjs     (under a second; exit 1 on any failure)
import * as S from './figs/seam-core.js';

const t0 = Date.now();
const app = await S.compareWithApp();
for (const l of app.lines) console.log(l);
console.log(`${app.ok ? 'ok  ' : 'FAIL'} the copies against src/: ${app.cases} cases, largest difference ${app.worst}`);

const n = S.seamNumbers(), z = S.ZONE_442, R = S.REACH_442;
const f4 = (p) => `[${p.map((x) => +x.toFixed(4)).join(', ')}]`;
console.log(`\n442 at t2.0.r0: depth ${n.depth}, zone ζ = ${z}, reach R = ${R}`);
console.log(`on the seam (a = ½, v = 1, g = 1): ${f4(n.onSeam)}`);
console.log(`the film's flow is all there is from ${n.flowWholeZones.toFixed(4)} zones in, d = ${n.flowWholeDist.toFixed(4)}`);
console.log('  d        a        v        w        shown');
for (const r of n.rows) console.log(`  ${r.d.toFixed(4).padStart(7)}  ${r.a.toFixed(4)}   ${r.v.toFixed(4)}   ${r.w.toFixed(4)}   ${f4(r.shown)}`);
console.log('the colour shown against the colour the law asks for (d from −0.75 to 0.75), by g:');
const gaps = [1, 0.9, 0.75, 0.5, 0.25, 0].map((g) => ({ g, gap: S.swapGap(z, R, g, 0.75, 1501).worst }));
for (const { g, gap } of gaps) console.log(`  g = ${String(g).padEnd(4)}  ${gap.toPrecision(4)}`);
const hard = S.seamStep(0, R, 1), hard0 = S.seamStep(0, 0, 1), soft = S.seamStep(z, R, 1);
console.log(`the step at the seam: hard mark ${hard.toPrecision(4)} (with no reach ${hard0.toPrecision(4)}); two exposures ${soft.toExponential(2)}`);

let ok = app.ok;
const want = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); ok = ok && cond; };
want(gaps[0].gap < 1e-15, 'at g = 1 the law holds to round-off');
want(gaps.slice(1).every((x, i) => x.gap > gaps[i].gap), 'below g = 1 the gap grows as g falls');
want(Math.abs(hard - 0.255) < 1e-12 && Math.abs(hard0 - 0.49) < 1e-12, 'the hard mark steps by 0.255 (0.49 with no reach)');
console.log(`\n${ok ? 'all ok' : 'FAILED'} (${Date.now() - t0} ms)`);
process.exit(ok ? 0 : 1);
