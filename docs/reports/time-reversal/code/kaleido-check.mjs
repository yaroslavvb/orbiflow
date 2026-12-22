#!/usr/bin/env node
// kaleido-check.mjs — checks the hero figure's core (code/figs/kaleido-core.js) against the facts the page quotes and
// against the app's own functions, read from the worktree's src/:
//
//   1. the eight values of ∗442 at t4.r1.0.r2 in imageOf's order, ours and the app's (imageOf of tcImages);
//   2. the phase table at 0, 0.75, 1.5, 3 and 4.5 s, ours against the one written down from clockPhase, and against
//      the app's clockPhase on its own plan (tcPlanOn), at 600 times;
//   3. the walk across walls: no copy reached with two values; around every 4-fold corner where a and c meet, the
//      eight values once each; half the copies run backwards;
//   4. each copy's value against the Clocks' own copies (clockCopies of buildClocks on the app's plan), copy by copy;
//   5. the full part of the scroll (fillPoly) against the app's fillPoly at 400 parts of the round;
//   6. the picture point by point: whether a point of the plane is on a scroll, and whether it is full, ours against
//      the Clocks' clockAt, at 3000 places and times;
//   7. when the two sides of each wall agree: home's a at 0.75 s and 3.75 s, home's c at 1.5 s and 4.5 s, b always;
//      and how the walls of each kind divide (checked against the phases themselves).
//
//   node docs/reports/time-reversal/code/kaleido-check.mjs     (a few seconds; exit 1 on any failure)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as K from './figs/kaleido-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const src = (f) => import(pathToFileURL(path.join(ROOT, 'src', f)).href);

let bad = 0;
const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) bad++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// 1. the values
const vals = K.closeValues().list, names = vals.map(K.valName);
ok(names.join(' ') === '0 r1 r2 3 1 r0 r3 2', `the values, in imageOf's order: ${names.join(', ')}`);
ok(vals.filter(K.isBack).length === 4, `of the ${vals.length} values, ${vals.filter(K.isBack).length} turn time round`);
ok(K.NAMES.join('') === 'abc' && K.PHI.map(K.valName).join(' ') === 'r1 0 r2', `φ(a), φ(b), φ(c) = ${K.PHI.map(K.valName).join(', ')} at m = ${K.M}, T = ${K.T} s`);

const { makeModel } = await src('model.js');
const { baseFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs } = await src('fluid-domain.js');
const { tcClear, tcSet, tcParse, tcImages } = await src('tc-store.js');
const { tcGroup, tcLocate } = await src('tc-kernel.js');
const G = await src('tc-group.js');
const C = await src('clocks.js');
tcSetRetryMs(0);
{
  const app = G.imageOf(tcImages(tcParse(K.PIECE.address), 3), K.M).list.map(K.valName);
  ok(app.join(' ') === names.join(' '), `the app's imageOf gives the same: ${app.join(', ')}`);
}

// 2. the phase table
const TIMES = [0, 0.75, 1.5, 3, 4.5];
const WRITTEN = { // the page's phase table for ∗642 at t4.r1.0.r2, written down from clockPhase (src/clocks.js)
  '0': [0, 0.125, 0.25, 0.5, 0.75], r1: [0.25, 0.125, 0, 0.75, 0.5], r2: [0.5, 0.375, 0.25, 0, 0.75], '3': [0.25, 0.375, 0.5, 0.75, 0],
  '1': [0.75, 0.875, 0, 0.25, 0.5], r0: [0, 0.875, 0.75, 0.5, 0.25], r3: [0.75, 0.625, 0.5, 0.25, 0], '2': [0.5, 0.625, 0.75, 0, 0.25],
};
const table = K.phaseTable(TIMES);
ok(table.every((row) => row.phases.every((q, j) => near(q, WRITTEN[row.name][j]))), 'the phase table at 0, 0.75, 1.5, 3, 4.5 s is the one written down');
for (const row of table) console.log(`       ${row.name.padEnd(3)} ${row.back ? '◀' : '▶'}  ${row.phases.map((q) => q.toFixed(3).slice(1)).join('  ')}`);

tcClear();
const model = makeModel(K.PIECE.sig);
tcSet({ ...tcParse(K.PIECE.address), sig: tcSigOf(model) });
const base = baseFluidDomain(model), grp = tcGroup(base), plan = tcPlanOn(model, base);
ok(plan && plan.index === 8, `the app plans ${K.PIECE.sig} ${K.PIECE.address}: N = ${plan && plan.index}, backwards ${plan && plan.tc.vals.filter((v) => v.r).length}`);
const appNames = plan.tc.vals.map(K.valName);
{
  const set = { vals: plan.tc.vals, m: plan.tc.m, period: C.CLOCK_PERIOD };
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    const s = -6 + (i * 18) / 600 + 0.0123;
    plan.tc.vals.forEach((v, vi) => { worst = Math.max(worst, K.phaseGap(K.phaseAt(v, s), C.clockPhase(set, vi, s))); });
  }
  ok(worst < 1e-12, `our phases against the app's clockPhase on its plan, 600 times × 8 values: worst ${worst.toExponential(1)}`);
}

// 3. the walk
const BOX = { x0: -12, x1: 12, y0: -12, y1: 12 };
const tile = K.tiling(BOX);
ok(tile.conflicts.length === 0, `the walk across walls: ${tile.copies.length} copies, ${tile.walls.length} walls, ${tile.conflicts.length} reached with two values`);
{
  let corners = 0, whole = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const P = [4 * i, 4 * j], round = tile.copies.filter((c) => Math.hypot(c.corners.ac[0] - P[0], c.corners.ac[1] - P[1]) < 1e-6);
    if (round.length !== 8) continue;
    corners++;
    if (new Set(round.map((c) => c.name)).size === 8) whole++;
  }
  ok(corners === 25 && whole === corners, `round each of the ${corners} corners where a and c meet (a 4-fold point of the lattice) the eight values once each: ${whole}`);
  const back = tile.copies.filter((c) => c.back).length;
  ok(Math.abs(back / tile.copies.length - 0.5) < 0.02, `copies running backwards: ${back} of ${tile.copies.length}`);
}

// 4. against the Clocks' own copies
const flat = { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle };
const set = C.buildClocks(grp, plan.tc, flat, !!(base.rosette || base.hasFunnel));
{
  const place = K.PIECE.scroll.place;
  ok(near(set.q[0], place[0], 1e-6) && near(set.q[1], place[1], 1e-6) && near(set.r, K.PIECE.scroll.reach, 1e-6), `the scroll stands where the Clocks put it, with a plan on too: (${set.q[0].toFixed(4)}, ${set.q[1].toFixed(4)}), reach ${set.r.toFixed(4)}`);
  const inside = (p) => p[0] > -6 && p[0] < 6 && p[1] > -6 && p[1] < 6;
  const app = C.clockCopies(set, (M, p) => inside(p), null, 2000);
  const ours = new Map(tile.copies.map((c) => { const p = K.apply(c.A, place); return [Math.round(p[0] * 1e4) + ':' + Math.round(p[1] * 1e4), c]; }));
  let same = 0, missing = 0;
  for (const cp of app) {
    const c = ours.get(Math.round(cp.p[0] * 1e4) + ':' + Math.round(cp.p[1] * 1e4));
    if (!c) { missing++; continue; }
    if (c.name === appNames[cp.vi]) same++;
  }
  ok(app.length === 72 && same === app.length && !missing, `each copy's value against the Clocks' own copies (clockCopies): ${same} of ${app.length} the same, ${missing} not found`);
}

// 5. fillPoly against the app's
{
  const S = C.SCROLL, laid = (poly) => set.lay(poly);
  let worst = 0, empty = 0;
  for (let i = 0; i < 400; i++) {
    const ph = i / 400 + 0.00037, a = K.fillPoly(ph), b = laid(C.fillPoly(ph, S));
    if (a.length !== b.length) { worst = Infinity; break; }
    if (!a.length) empty++;
    for (let j = 0; j < a.length; j++) worst = Math.max(worst, Math.hypot(a[j][0] - b[j][0], a[j][1] - b[j][1]));
  }
  ok(worst < 1e-6, `the full part of the scroll against the app's fillPoly, 400 parts of the round: worst ${worst.toExponential(1)} (plane units)`);
}

// 6. the picture, point by point, against the Clocks' clockAt
{
  const inPoly = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) c = !c;
    }
    return c;
  };
  const body = K.PIECE.scroll.poly;
  // (a copy of ours that holds the point: the one whose triangle it is in)
  const inTri = (c, p) => {
    const [A, B, D] = [c.corners.ac, c.corners.ab, c.corners.bc], s = (P, Q, R) => (Q[0] - P[0]) * (R[1] - P[1]) - (Q[1] - P[1]) * (R[0] - P[0]);
    const d1 = s(A, B, p), d2 = s(B, D, p), d3 = s(D, A, p);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const inv = (A) => { const det = A[0] * A[4] - A[1] * A[3]; return [A[4] / det, -A[1] / det, (A[1] * A[5] - A[4] * A[2]) / det, -A[3] / det, A[0] / det, (A[3] * A[2] - A[0] * A[5]) / det]; };
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let agree = 0, total = 0, onScroll = 0, full = 0;
  for (let i = 0; i < 3000; i++) {
    const p = [-5 + 10 * rnd(), -5 + 10 * rnd()], s = 6 * rnd();
    const c = tile.copies.find((cc) => inTri(cc, p));
    if (!c) continue;
    const home = K.apply(inv(c.A), p);
    const ourInside = inPoly(body, home[0], home[1]);
    const ourFull = ourInside && inPoly(K.fillPoly(K.phaseAt(c.v, s)), home[0], home[1]);
    const app = C.clockAt(set, (tc, y) => tcLocate(tc, y), [p[0], p[1], 1], s);
    total++;
    if (ourInside) onScroll++;
    if (ourFull) full++;
    if (!!app.inside === ourInside && !!app.full === ourFull) agree++;
  }
  ok(agree === total, `the picture against the Clocks' clockAt, point by point: ${agree} of ${total} agree (${onScroll} on a scroll, ${full} full)`);
}

// 7. the walls
{
  const home = tile.walls.filter((w) => w.i === 0), by = Object.fromEntries(home.map((w) => [w.type, w]));
  const say = (w) => (w.moments.kind === 'twice' ? w.moments.times.join(' s and ') + ' s' : w.moments.kind);
  ok(K.valName(by.a.w) === 'r1' && by.a.moments.times.join() === '0.75,3.75', `across home's a (value ${K.valName(by.a.w)}) the two sides agree at ${say(by.a)}`);
  ok(K.valName(by.c.w) === 'r2' && by.c.moments.times.join() === '1.5,4.5', `across home's c (value ${K.valName(by.c.w)}) at ${say(by.c)}`);
  ok(K.valName(by.b.w) === '0' && by.b.moments.kind === 'always', `across home's b (value ${K.valName(by.b.w)}): ${say(by.b)}`);
  // the moments are where the two sides' phases meet
  let worst = 0, other = 0;
  for (const w of tile.walls) {
    for (const s of w.moments.times) worst = Math.max(worst, K.phaseGap(K.phaseAt(w.v1, s), K.phaseAt(w.v2, s)));
    if (w.moments.kind === 'twice') for (let s = 0; s < 6; s += 0.05) {
      const g = K.phaseGap(K.phaseAt(w.v1, s), K.phaseAt(w.v2, s)), d = Math.min(...w.moments.times.map((x) => Math.abs(x - s)), Math.abs(s - w.moments.times[0] - 6));
      if (g < 1e-9 && d > 1e-6) other++;
    }
  }
  ok(worst < 1e-12 && !other, `at every wall's two moments its sides' phases meet (worst ${worst.toExponential(1)}), and at no other time sampled (${other})`);
  const count = {};
  for (const w of tile.walls) { const k = w.type + ':' + K.valName(w.w); count[k] = (count[k] || 0) + 1; }
  const kinds = Object.keys(count).sort();
  ok(kinds.join(' ') === 'a:r1 a:r3 b:0 c:r0 c:r2' && near(count['a:r1'], count['a:r3'], 8) && near(count['c:r0'], count['c:r2'], 8),
    `walls by kind and value: ${kinds.map((k) => k + ' ' + count[k]).join(', ')} (a: r1 agree at 0.75/3.75 s, r3 at 2.25/5.25; c: r2 at 1.5/4.5, r0 at 0/3; b always)`);
}
tcClear();
console.log(bad ? `${bad} check(s) failed` : 'all the hero figure\'s checks pass');
process.exit(bad ? 1 : 0);
