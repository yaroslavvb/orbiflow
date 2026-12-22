#!/usr/bin/env node
// sims.mjs — the figures' simulations, run headless: each figure's DOM-free core (code/figs/<name>-core.js) is run here
// as the figure runs it, and every number the page quotes from a figure's own model is written to code/sims.json, with
// what it is and the call that made it. The page shows each such number in a <span data-sim="key">, and code/check.mjs
// sets every one against this file.
//
//   node docs/reports/time-reversal/code/sims.mjs               the quick part: every figure but the small Jets' fluid
//                                                                (about a second); the Jets' numbers already in
//                                                                sims.json are kept as they are
//   node docs/reports/time-reversal/code/sims.mjs --full        also the small Jets' fluid: its four designs for 8
//                                                                periods each, the same without swirl confinement,
//                                                                and 24 periods of the app's design (about a minute;
//                                                                run it on a machine that is not busy)
//   --check    compute and compare with sims.json instead of writing it: exit 1 if a number the page shows would change
//   --print    print every number and write nothing (with no --full, the small Jets' fluid's as sims.json has them)
//
// It needs nothing but Node (20 or later) and the files of code/: the cores import code/law.js, code/groups.json and
// code/figs/kaleido-scroll.js, never the app's src/ (code/check.mjs does that).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as heat from './figs/heat-core.js';
import * as lag from './figs/lag-core.js';
import * as seam from './figs/seam-core.js';
import * as corner from './figs/corner-core.js';
import * as wall from './figs/wall-core.js';
import * as kaleido from './figs/kaleido-core.js';
import * as dial from './figs/dial-core.js';
import * as card from './figs/card-core.js';
import * as jets from './figs/jets-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'sims.json');
const argv = process.argv.slice(2);
const FULL = argv.includes('--full'), CHECK = argv.includes('--check'), PRINT = argv.includes('--print');

// ---- how the page writes a number --------------------------------------------------------------------------------
const minus = (s) => s.replace(/e\+/, 'e').replace(/-/g, '−');
const F = {
  int: (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','),   // 1150 → 1,150
  p3: (x) => x.toPrecision(3),                                     // 0.07953 → 0.0795, 0.37 → 0.370
  fix: (d) => (x) => x.toFixed(d),
  num: (d) => (x) => String(+x.toFixed(d)),                        // 0.8437499999999998 → 0.84375
  sci: (x) => minus(x.toExponential(2)),                           // 9.1234e-5 → 9.12e−5
  // n significant figures, written 2.45e4 or 3.4e−15 outside 0.001 to 1,000
  sig: (n, m = n) => (x) => (Math.abs(x) >= 1e-3 && Math.abs(x) < 1e3 ? x.toPrecision(n) : minus(x.toExponential(m - 1))),
  list: (f) => (xs) => xs.map(f).join(', '),
  text: (s) => String(s),
};

// ---- the numbers: [key, level, what it is, the call that makes it, () => value, format] ---------------------------
// level 'quick' runs every time; 'full' only with --full (the small Jets' fluid). Values are computed once per run.
const memo = new Map();
const once = (name, fn) => () => { if (!memo.has(name)) memo.set(name, fn()); return memo.get(name); };
const heatTable = once('heat', () => heat.blowUpTable());
const heatRow = (noise) => heatTable().find((r) => r.noise === noise);
const fin = once('fin', () => heat.finTable([0.25, 1, 4, 16]));
const fourier = once('fourier', () => heat.fourierTable([16, 32, 64, 128]));
const replay = once('replay', () => lag.replaySolve());
const seamN = once('seam', () => seam.seamNumbers());
const cornerCheck = once('corner', () => corner.checkCorner());
const wallCheck = once('wall', () => wall.checkWall(4));
const groups = once('groups', () => JSON.parse(fs.readFileSync(path.join(HERE, 'groups.json'), 'utf8')));
const cardCheck = once('card', () => card.checkCard(groups()));
const solve = once('solve', () => {
  const sim = jets.createJets({ mode: 'two' });
  let covered = -1;
  while (sim.steps < 440) { sim.step(); if (covered < 0 && sim.ring().covered >= sim.ring().need) covered = sim.steps; }
  return { covered, readyAt: sim.readyAt, wholeAt: sim.wholeAt, zone: sim.zone, reach: sim.reach, NX: sim.NX, NY: sim.NY };
});
const exp = once('exp', () => jets.experiments({ periods: 8 }));
const expOff = once('expOff', () => jets.experiments({ periods: 8, curl: 0, modes: ['sources', 'two'] }));
const plat = once('plateau', () => jets.plateau({ mode: 'two', periods: 24, last: 10 }));
const lastOf = (mode) => exp().modes[mode].last;
const periodOf = (mode, k) => exp().modes[mode].periods.find((q) => q.k === k);
const SOLVE_K = Math.floor(jets.turnSolveSteps(jets.T) / (jets.T * jets.RATE)); // the period the 1,150 steps end in (k = 3: the 4th)

const DEFS = [
  // the heat figure (code/figs/heat-core.js)
  ['heat.growth', 'quick', 'the factor by which one explicit step back grows the ring\'s finest wiggle (N = 128, κ = 1e-3, dt = 0.005)', 'wiggleGrowth(RING)', () => heat.wiggleGrowth(heat.RING), F.fix(4)],
  ['heat.blowUpRoundoff', 'quick', 'steps back until the solve\'s error is as large as the drop, with no error added (round-off alone)', 'blowUpTable(), noise 0', () => heatRow(0).steps, F.int],
  ['heat.blowUp16', 'quick', 'the same with an error of 1e-16 added to every cell (the figure opens there)', 'blowUpTable(), noise 1e-16', () => heatRow(1e-16).steps, F.int],
  ['heat.blowUp12', 'quick', 'the same with an error of 1e-12 added to every cell', 'blowUpTable(), noise 1e-12', () => heatRow(1e-12).steps, F.int],
  ['heat.wiggle16', 'quick', 'steps for an error of 1e-16 lying wholly in the finest wiggle to reach the drop\'s size', 'wiggleSteps(1e-16)', () => heat.wiggleSteps(1e-16), F.int],
  ['heat.fin.gamma1', 'quick', 'the moments (parts of the period) about which harmonics 1, 2 and 5 of the response are symmetric, at γ = 1', 'finTable([1])', () => { const r = fin()[1]; return [r.h1, r.h2, r.h5]; }, F.list(F.fix(4))],
  ['heat.fin.miss', 'quick', 'the best mirror\'s miss, as a share of the response\'s size, at γ = 0.25, 1, 4, 16', 'finTable([0.25, 1, 4, 16])[i].err', () => fin().map((r) => r.err), F.list(F.fix(3))],
  ['heat.fourier.back', 'quick', 'exact Fourier: the top mode\'s factor back from t = 1, for N = 16, 32, 64, 128', 'fourierTable([16, 32, 64, 128])[i].backFactor', () => fourier().map((r) => r.backFactor), F.list(F.sig(3))],
  ['heat.fourier.err', 'quick', 'exact Fourier: the error coming back from u(1) as double precision holds it, for N = 16, 32, 64', 'fourierTable(…)[i].errExact', () => fourier().slice(0, 3).map((r) => r.errExact), F.list(F.sig(3, 2))],
  // round-off times 1.69e70: its second figure differs between Node 25 (2.1e54) and Node 26 (2.2e54), so one figure
  ['heat.fourier.err128', 'quick', 'the same for N = 128, to one figure (its second depends on the engine\'s round-off)', 'fourierTable(…)[3].errExact', () => fourier()[3].errExact, F.sig(1)],
  // the lag figure (code/figs/lag-core.js)
  ['lag.slots', 'quick', 'places in the film\'s ring at T = 6 s', 'turnSlots(6)', () => lag.turnSlots(6), F.int],
  ['lag.need', 'quick', 'seconds of film the ring must hold: a period, the fade and one picture', 'turnNeed(6)', () => lag.turnNeed(6), F.fix(3)],
  ['lag.solveSteps', 'quick', 'steps of the solve at T = 6 s', 'turnSolveSteps(6)', () => lag.turnSolveSteps(6), F.int],
  ['lag.firstCover', 'quick', 'the step after which the ring first covers the need, in the replay of a solve', 'replaySolve().firstCover', () => replay().firstCover, F.int],
  ['lag.shortStep', 'quick', 'the step before it, the last at which the ring does not cover the need', 'replaySolve().shortBefore.step', () => replay().shortBefore.step, F.int],
  ['lag.short', 'quick', 'how far (seconds) the ring\'s cover falls short of the need at that step: the clock summed a sixtieth at a time (exactly, the two are equal there)', 'replaySolve().shortBefore.by', () => replay().shortBefore.by, F.sig(2)],
  ['lag.w2', 'quick', 'the fade\'s weight w₂ at clock 0.8 s for τ = 1.5 s (lag 0.1 s)', 'turnTimes(0.8, 1.5, 6).w2', () => lag.turnTimes(0.8, 1.5, 6).w2, F.num(6)],
  // the seam figure (code/figs/seam-core.js)
  ['seam.zone442', 'quick', '442\'s zone ζ at t2.0.r0', 'ZONE_442', () => seam.ZONE_442, F.fix(3)],
  ['seam.reach442', 'quick', '442\'s reach R at t2.0.r0', 'REACH_442', () => seam.REACH_442, F.fix(5)],
  ['seam.onSeam', 'quick', 'the premultiplied colour on the seam (a = ½, v = 1, g = 1) of the blue and orange inks', 'seamNumbers().onSeam', () => seamN().onSeam, (p) => '[' + p.map((x) => +x.toFixed(4)).join(', ') + ']'],
  ['seam.gapHalf', 'quick', 'the largest channel gap between the colour shown and the colour the law asks for at g = 0.5', 'seamNumbers().swapAtHalf', () => seamN().swapAtHalf, F.fix(4)],
  ['seam.hardStep', 'quick', 'the hard mark\'s step in colour at the seam', 'seamNumbers().hardStep', () => seamN().hardStep, F.fix(3)],
  // the corner figure (code/figs/corner-core.js)
  ['corner.default', 'quick', 'pairs of offsets that fit at the figure\'s opening: a corner of 6, a turning, b keeping, ÷4', 'grid(6, 1, 0, 4).count', () => corner.grid(6, 1, 0, 4).count, F.int],
  ['corner.p4both', 'quick', 'pairs that fit at a corner of 4 with both mirrors turning, ÷4', 'grid(4, 1, 1, 4).count', () => corner.grid(4, 1, 1, 4).count, F.int],
  ['corner.p3one', 'quick', 'pairs that fit at a corner of 3 with one mirror turning, ÷4', 'grid(3, 1, 0, 4).count', () => corner.grid(3, 1, 0, 4).count, F.int],
  ['corner.cases', 'quick', 'cases of the grid checked against the brute force and the rule by hand (p 2, 3, 4, 6; every turning; m 2, 3, 4, 6, 8, 12)', 'checkCorner().cases', () => cornerCheck().cases, F.int],
  // the wall figure (code/figs/wall-core.js)
  ['wall.settings', 'quick', 'settings of two walls at ÷4 whose group the figure names', 'checkWall(4).settings', () => wallCheck().settings, F.int],
  ['wall.groups', 'quick', 'how many of those settings give each space-time group', 'checkWall(4).names', () => Object.entries(wallCheck().names).map(([n, l]) => `${n} ${l.length}`).join(', '), F.text],
  // the hero figure (code/figs/kaleido-core.js)
  ['kaleido.values', 'quick', 'the values of ∗442\'s copies at t4.r1.0.r2, in imageOf\'s order', 'closeValues().list', () => kaleido.closeValues().list.map(kaleido.valName).join(', '), F.text],
  ['kaleido.back', 'quick', 'of those, how many turn time round', 'closeValues().list.filter(isBack)', () => kaleido.closeValues().list.filter(kaleido.isBack).length, F.int],
  ['kaleido.agree', 'quick', 'when the two sides of home\'s walls a and c agree (seconds)', 'wallMoments(φ(a)), wallMoments(φ(c))', () => [kaleido.wallMoments(kaleido.PHI[0]).times, kaleido.wallMoments(kaleido.PHI[2]).times], (x) => `a: ${x[0].join(' s and ')} s; c: ${x[1].join(' s and ')} s`],
  // the dial (code/figs/dial-core.js)
  ['dial.ac', 'quick', 'a·c and c·a for ∗642\'s a = r1 and c = r2 at m = 4', 'times(a, c, 4), times(c, a, 4)', () => [dial.nameOf(dial.times(dial.value(1, 1, 4), dial.value(2, 1, 4), 4)), dial.nameOf(dial.times(dial.value(2, 1, 4), dial.value(1, 1, 4), 4))], (x) => `a·c = ${x[0]}, c·a = ${x[1]}`],
  // the card (code/figs/card-core.js, from code/groups.json)
  ['card.worked', 'quick', 'the worked presses card-core replays from groups.json, and how many land as the app\'s card lands', 'checkCard(groups.json)', () => { const c = cardCheck(); return `${c.results.filter((r) => r.ok).length} of ${c.results.length}`; }, F.text],
  // the small Jets, the solve alone (code/figs/jets-core.js): 440 steps
  ['jets.grid', 'quick', 'the small Jets\' grid', 'createJets().NX, .NY', () => `${solve().NX} × ${solve().NY}`, F.text],
  ['jets.solve', 'quick', 'the solve in the small Jets: the step after which the ring covers the need, the step the gain is first read, the step it is whole, and the steps left of 1,150', 'createJets({ mode: "two" }) stepped 440 times', () => { const s = solve(); return [s.covered, s.readyAt, s.wholeAt, jets.turnSolveSteps(jets.T) - s.wholeAt]; }, F.list(F.int)],
  ['jets.mark', 'quick', 'the strip\'s zone and reach (a piece of depth 0.5, nozzle radius 0.056)', 'createJets().zone, .reach', () => [solve().zone, solve().reach], F.list(F.fix(3))],
  // the small Jets' fluid (code/figs/jets-core.js): --full
  ['jets.two.flow', 'full', 'two exposures (the app now), confinement 3.75: the forward half\'s flow against itself a period before, in the 8th period (root mean square, as a share of the flow)', 'experiments({ periods: 8 }).modes.two.last.flow', () => lastOf('two').flow, F.p3],
  ['jets.two.flowSolveEnd', 'full', 'the same in the period the solve\'s 1,150 steps end in (the 4th)', `experiments().modes.two.periods[k = ${SOLVE_K}].flow`, () => periodOf('two', SOLVE_K).flow, F.p3],
  ['jets.two.flowByPeriod', 'full', 'the same in periods 2 to 8', 'experiments().modes.two.periods[].flow', () => exp().modes.two.periods.map((q) => q.flow), F.list(F.p3)],
  ['jets.two.law', 'full', 'two exposures: the law\'s error in the 8th period, Σ|P(ρy, s) − P(y, s − lag)| / ΣP', 'experiments().modes.two.last.law', () => lastOf('two').law, F.p3],
  ['jets.two.onward', 'full', 'two exposures: the same error read as if the wall kept time (against s − τ)', 'experiments().modes.two.last.onward', () => lastOf('two').onward, F.p3],
  ['jets.sources.law', 'full', 'sources only (dd1db773): the law\'s error in the 8th period', 'experiments().modes.sources.last.law', () => lastOf('sources').law, F.p3],
  ['jets.sources.onward', 'full', 'sources only: the error read as if the wall kept time', 'experiments().modes.sources.last.onward', () => lastOf('sources').onward, F.p3],
  ['jets.two.cutAgree', 'full', 'two exposures: the cut at the wall at the two moments of agreement, 8th period (1: a place like any other)', 'experiments().modes.two.agree.cut', () => exp().modes.two.agree.cut, F.p3],
  ['jets.two.cutElsewhere', 'full', 'two exposures: the cut at the wall at the other 22 readings of the 8th period', 'experiments().modes.two.agree.elsewhere', () => exp().modes.two.agree.elsewhere, F.p3],
  ['jets.hard.cutAgree', 'full', 'hard mark: the cut at the two moments of agreement', 'experiments().modes.hard.agree.cut', () => exp().modes.hard.agree.cut, F.p3],
  ['jets.hard.cutElsewhere', 'full', 'hard mark: the cut at the other readings', 'experiments().modes.hard.agree.elsewhere', () => exp().modes.hard.agree.elsewhere, F.p3],
  ['jets.hard.law', 'full', 'hard mark: the law\'s error in the 8th period', 'experiments().modes.hard.last.law', () => lastOf('hard').law, F.p3],
  ['jets.laid.leak', 'full', 'film laid into the fluid (81296b31): the share of the forward half\'s ink that is laid film that crossed the wall, 8th period', 'experiments().modes.laid.last.leak', () => lastOf('laid').leak, F.p3],
  ['jets.laid.leakFirst', 'full', 'the same in the 2nd period', 'experiments().modes.laid.periods[k = 1].leak', () => periodOf('laid', 1).leak, F.p3],
  ['jets.laid.cutElsewhere', 'full', 'film laid into the fluid: the cut at the wall at the other readings, 8th period', 'experiments().modes.laid.agree.elsewhere', () => exp().modes.laid.agree.elsewhere, F.p3],
  ['jets.laid.law', 'full', 'film laid into the fluid: the law\'s error in the 8th period', 'experiments().modes.laid.last.law', () => lastOf('laid').law, F.p3],
  ['jets.off.two.flow', 'full', 'two exposures without swirl confinement: the flow\'s change in the 8th period', 'experiments({ curl: 0 }).modes.two.last.flow', () => expOff().modes.two.last.flow, F.p3],
  ['jets.off.sources.flow', 'full', 'sources only without swirl confinement: the flow\'s change in the 8th period', 'experiments({ curl: 0 }).modes.sources.last.flow', () => expOff().modes.sources.last.flow, F.sci],
  ['jets.off.sources.law', 'full', 'sources only without swirl confinement: the law\'s error in the 8th period', 'experiments({ curl: 0 }).modes.sources.last.law', () => expOff().modes.sources.last.law, F.p3],
  // with confinement the fluid is chaotic, and engines part in the third figure from about the 13th period: two figures
  ['jets.plateau.onLeast', 'full', 'two exposures with confinement, run 24 periods: the least change of the flow over periods 15 to 24 (two figures: chaotic)', 'plateau().runs[0].tail.least', () => plat().runs[0].tail.least, F.sig(2)],
  ['jets.plateau.onMost', 'full', 'the same: the most', 'plateau().runs[0].tail.most', () => plat().runs[0].tail.most, F.sig(2)],
  ['jets.plateau.onRatio', 'full', 'the same: the mean ratio of one period\'s change to the one before', 'plateau().runs[0].tail.ratio', () => plat().runs[0].tail.ratio, F.sig(2)],
  ['jets.plateau.offRatio', 'full', 'two exposures without confinement, 24 periods: the mean ratio of one period\'s change to the one before, periods 15 to 24', 'plateau().runs[1].tail.ratio', () => plat().runs[1].tail.ratio, F.p3],
  ['jets.plateau.offLast', 'full', 'the same: the change in the 24th period', 'plateau().runs[1].flow at period 24', () => { const f = plat().runs[1].flow; return f[f.length - 1]; }, F.sci],
];

// ---- run ---------------------------------------------------------------------------------------------------------
const t0 = Date.now();
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { values: {} };
const fresh = {};
const level = FULL ? 'full' : 'quick';
for (const [key, lv, what, from, fn, fmt] of DEFS) {
  if (lv === 'full' && !FULL) continue;
  const value = fn();
  fresh[key] = { text: fmt(value), value: roundTo(value), level: lv, what, from };
}
const seconds = (Date.now() - t0) / 1000;

/** A hash of what a level's numbers come from: for 'full' the small Jets' core (it imports nothing) and the calls the
 *  --full keys make; for 'quick' every core, law.js, groups.json and kaleido-scroll.js. sims.json records it, so --check
 *  can tell whether the --full numbers it does not run again were made by the core and the calls as they are now. */
function coresHash(lv) {
  const h = createHash('sha256');
  const files = lv === 'full' ? ['figs/jets-core.js']
    : [...fs.readdirSync(path.join(HERE, 'figs')).filter((f) => f.endsWith('-core.js') || f === 'kaleido-scroll.js').map((f) => 'figs/' + f), 'law.js', 'groups.json'].sort();
  for (const f of files) { h.update(f + '\n'); h.update(fs.readFileSync(path.join(HERE, f))); }
  if (lv === 'full') for (const [key, l, , from, fn] of DEFS) if (l === 'full') h.update(`${key} ${from} ${fn}\n`);
  return h.digest('hex').slice(0, 12);
}
const FORMAT = Object.fromEntries(DEFS.map((d) => [d[0], d[5]]));

function roundTo(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : +v.toPrecision(12);
  if (Array.isArray(v)) return v.map(roundTo);
  return v;
}

if (PRINT && !CHECK) {
  // print only, and write nothing: the numbers computed now, and those of the small Jets' fluid as sims.json has them
  // when this run is quick
  for (const [key] of DEFS) {
    const e = fresh[key], was = old.values[key];
    if (e) console.log(`${key.padEnd(24)} ${e.text}`);
    else if (was) console.log(`${key.padEnd(24)} ${FORMAT[key](was.value)}   (sims.json, made with ${old.made?.full?.node ?? '?'})`);
    else console.log(`${key.padEnd(24)} (not in sims.json: run --full)`);
  }
  process.exit(0);
}
if (CHECK) for (const [k, e] of Object.entries(fresh)) console.log(`${k.padEnd(24)} ${e.text}`);

if (CHECK) {
  let bad = 0;
  for (const [key, e] of Object.entries(fresh)) {
    const was = old.values[key];
    if (!was) { console.log(`FAIL ${key}: not in sims.json`); bad++; continue; }
    if (was.text !== e.text) { console.log(`FAIL ${key}: sims.json says ${was.text}, the core now gives ${e.text}`); bad++; }
  }
  const skipped = DEFS.filter((d) => d[1] === 'full' && !FULL);
  let stale = false;
  if (skipped.length) {
    // the numbers not run again: they must all be in the file, made by the Jets' core as it is now
    const absent = skipped.filter(([k]) => !old.values[k]).map(([k]) => k);
    stale = !old.made?.full || old.made.full.cores !== coresHash('full');
    if (absent.length) { console.log(`FAIL not in sims.json (run --full): ${absent.join(', ')}`); bad += absent.length; }
    if (stale) { console.log(`FAIL the ${skipped.length} numbers of the small Jets' fluid were made by another figs/jets-core.js or other calls (run --full again)`); bad++; }
    // and each written as this file writes it now, from the value kept
    for (const [k] of skipped) {
      const was = old.values[k];
      if (was && FORMAT[k](was.value) !== was.text) { console.log(`FAIL ${k}: sims.json writes ${was.text}, this file now writes ${FORMAT[k](was.value)} (run sims.mjs again)`); bad++; }
    }
  }
  console.log(`${bad ? 'FAIL' : 'ok  '} ${Object.keys(fresh).length} numbers computed again (${level}) and set against sims.json: ${bad} differ`
    + (skipped.length && !stale ? `; the ${skipped.length} of the small Jets' fluid not run again, made by this figs/jets-core.js with ${old.made.full.node}` : '')
    + ` (${seconds.toFixed(1)} s)`);
  process.exit(bad ? 1 : 0);
}

// write: the numbers computed now, and the --full ones of the file kept when this run is quick
const values = {};
for (const [key] of DEFS) {
  if (fresh[key]) values[key] = fresh[key];
  else if (old.values[key]) values[key] = { ...old.values[key], text: FORMAT[key](old.values[key].value) };   // kept, written as now
}
const missing = DEFS.filter(([k]) => !values[k]).map(([k]) => k);
const made = { ...(old.made || {}) };
made.quick = { node: process.version, cores: coresHash('quick') };
if (FULL) made.full = { node: process.version, seconds: +seconds.toFixed(1), cores: coresHash('full') };
const out = {
  about: 'The numbers the page quotes from its figures\' own models, written by code/sims.mjs from code/figs/*-core.js. '
    + 'text is what the page shows (in a <span data-sim="key">); value is the number as computed (12 significant figures); '
    + 'level "full" needs node code/sims.mjs --full (the small Jets\' fluid, about a minute). code/check.mjs sets the page against this file.',
  made,
  values: Object.fromEntries(Object.keys(values).sort().map((k) => [k, values[k]])),
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${Object.keys(fresh).length} numbers computed (${level}, ${seconds.toFixed(1)} s)${level === 'quick' ? `, ${Object.keys(values).length - Object.keys(fresh).length} of the small Jets' fluid kept from the file` : ''}`);
if (missing.length) console.log(`not yet in sims.json (run with --full): ${missing.join(', ')}`);
