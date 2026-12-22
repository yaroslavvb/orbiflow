#!/usr/bin/env node
// jets-check.mjs — checks the jets figure's core (code/figs/jets-core.js) against the app's own functions, read from the
// worktree's src/, and against the facts the page quotes:
//
//   1. every function the core copies from the app (tc-turn.js: the ring, the lag, the bracket, the mark, the two
//      exposures, the zone and the reach, the solve's length and pace; jets.js: the round; fluid-quality.js: the fluid's
//      numbers at viscosity 0.75), over a sweep of inputs: the largest difference of each must be 0;
//   2. the solve of the two exposures: 1,150 steps for T = 6 s; the ring covers the need after step 396 (the gain is
//      first read at step 397) and the gain is whole at step 433, so 717 steps (1.99 periods) remain; and its pace: fed
//      as the figure feeds it (createSolveFeed of figs/jets.js), the solve takes as many frames as the app's
//      createTurnPace fed as src/fluid-loop.js feeds it, at 120, 60, 40, 30 and 25 frames a second, with a mouse and
//      a finger (at 30: 155 frames and 292);
//   3. the mark on the strip (the piece's depth 0.5): zone 0.084 (1.5 nozzle radii of 0.056), reach 0.375; on every
//      cell a(ρy) = 1 − a(y) and v(ρy) = v(y); the flow is drawn towards the film's in the backward half only;
//   4. the swap symmetry the two exposures rest on: turnOverOf(Y, F, a, v, 1) = turnOverOf(F, Y, 1 − a, v, 1);
//   5. the lag is 0, in whole steps, at s = τ/2 and τ/2 + T/2 (0.75 s and 3.75 s for τ = 1.5 s).
//
//   node docs/reports/time-reversal/code/jets-check.mjs            (a few seconds; exit 1 on any failure)
//   node docs/reports/time-reversal/code/jets-check.mjs --numbers  (also experiments() and plateau(): about 30 s on
//                                                                    a desktop; run it on a machine that is not busy)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as J from './figs/jets-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const src = (f) => import(pathToFileURL(path.join(ROOT, 'src', f)).href);
const [tcTurn, jets, quality] = await Promise.all([src('tc-turn.js'), src('jets.js'), src('fluid-quality.js')]);

let bad = 0;
const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) bad++; };

// 1. the copies against the app
const cmp = J.compareWithApp({ tcTurn, jets, quality });
for (const [name, d] of Object.entries(cmp.diffs)) ok(d === 0, `${name}: the core's copy and the app's differ by at most ${d}`);

// 2. the solve
ok(J.turnSolveSteps(J.T) === 1150, `the solve's length for T = 6 s: ${J.turnSolveSteps(J.T)} steps`);
const sim = J.createJets({ mode: 'two' });
let coveredAt = -1;
while (sim.steps < 440) { sim.step(); if (coveredAt < 0 && sim.ring().covered >= sim.ring().need) coveredAt = sim.steps; }
ok(coveredAt === 396, `the ring covers the need (${J.turnNeed(J.T).toFixed(4)} s) after step ${coveredAt}`);
ok(sim.readyAt === 397 && sim.wholeAt === 433, `the gain is first read at step ${sim.readyAt} and is whole at step ${sim.wholeAt}`);
ok(1150 - sim.wholeAt === 717 && Math.abs((1150 - sim.wholeAt) / 360 - 1.99) < 0.005, `${1150 - sim.wholeAt} steps (${((1150 - sim.wholeAt) / 360).toFixed(2)} periods) remain after it`);
// the pace: the figure feeds its copy of createTurnPace as src/fluid-loop.js feeds the app's (no reading on a solve's
// first frame, then the real time since the last frame), so on a screen of any rate the solve takes as many frames
const { createSolveFeed } = await import('./figs/jets.js');
const toSolve = (next, hz) => { let left = 1150, f = 0, now = 5000; while (left > 0) { left -= next(now); now += 1000 / hz; f++; } return f; };
for (const touch of [false, true]) {
  for (const hz of [120, 60, 40, 30, 25]) {
    const feed = createSolveFeed(touch), pace = tcTurn.createTurnPace(touch);
    let at = 0;
    const a = toSolve((now) => feed.next(now, 1000 / 60), hz);
    const b = toSolve((now) => { const k = pace.next(at > 0 ? now - at : NaN, 1000 / 60); at = now; return k; }, hz);
    ok(a === b && (hz !== 30 || a === (touch ? 292 : 155)), `the solve's pace at ${hz} Hz, ${touch ? 'a finger' : 'a mouse'}: ${a} frames as the figure feeds it, ${b} as the app does`);
  }
}

// 3. the mark
ok(Math.abs(sim.zone - 0.084) < 1e-12 && Math.abs(sim.reach - 0.375) < 1e-12, `zone ${sim.zone.toFixed(4)}, reach ${sim.reach.toFixed(4)}`);
let sym = 0, fwdW = 0;
for (let i = 0; i < sim.NX; i++) {
  const r = sim.NX - 1 - i;
  sym = Math.max(sym, Math.abs(sim.mark.a[r] - (1 - sim.mark.a[i])), Math.abs(sim.mark.v[r] - sim.mark.v[i]));
  if (i < sim.H) fwdW = Math.max(fwdW, sim.mark.w[i]);
}
ok(sym < 1e-12, `a(ρy) = 1 − a(y) and v(ρy) = v(y) on every cell (largest error ${sym.toExponential(1)})`);
ok(fwdW === 0, 'the forward half takes none of the film’s flow');

// 4. the swap symmetry
let swap = 0, seed = 3;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (let n = 0; n < 5000; n++) {
  const y = [rnd(), rnd(), rnd(), rnd()], f = [rnd(), rnd(), rnd(), rnd()], a = rnd(), v = rnd();
  const p = J.turnOverOf(y, f, a, v, 1), q = J.turnOverOf(f, y, 1 - a, v, 1);
  for (let i = 0; i < 4; i++) swap = Math.max(swap, Math.abs(p[i] - q[i]));
}
ok(swap < 1e-12, `turnOverOf(Y, F, a, v, 1) = turnOverOf(F, Y, 1 − a, v, 1) (largest error ${swap.toExponential(1)})`);

// 5. the lag
const tauSteps = 90, lagAt = (step) => (((2 * step - tauSteps) % 360) + 360) % 360;
ok(lagAt(45) === 0 && lagAt(225) === 0 && J.turnLag(0.75, 1.5, 6) === 0 && J.turnLag(3.75, 1.5, 6) === 0, 'the lag is 0 at 0.75 s and 3.75 s (steps 45 and 225 of the period)');

if (process.argv.includes('--numbers')) {
  const r4 = (k, v) => (typeof v === 'number' ? +v.toPrecision(4) : v);
  for (const curl of [J.CURL, 0]) {
    const e = J.experiments({ periods: 8, curl });
    console.log(`\nexperiments, confinement ${curl}:`);
    for (const [mode, m] of Object.entries(e.modes)) {
      console.log(`  ${mode}: the cut at the moments of agreement ${r4(0, m.agree.cut)}, elsewhere ${r4(0, m.agree.elsewhere)} (most ${r4(0, m.agree.most)})`);
      for (const q of m.periods) console.log('   ', JSON.stringify(q, r4));
    }
  }
  const p = J.plateau({ mode: 'two', periods: 24, last: 10 });
  for (const r of p.runs) console.log(`\nplateau, confinement ${r.curl}: flow change by period`, r.flow.map((x) => +x.toPrecision(3)).join(' '), '\n  the last ten:', JSON.stringify(r.tail, r4));
}
console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
