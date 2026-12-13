#!/usr/bin/env node
// clocks-slide.mjs — every slider of the pre-coded hyperbolic surfaces, end to end, in the Clocks print: does a
// scroll leap, turn over or change size at a step?
//
//   node tools/clocks-slide.mjs [--only 3333,oo] [--parts 8]
//
// No browser: the scroll is placed by src/clocks.js as the page places it. Exits 1 if a scroll leapt or a placing
// threw. Made for his rule that nothing may jump while a slider moves (30 Nov 2026), after the Ripples' sweep
// (tools/waves-sweep.mjs), whose steps these are: a Length runs from where it stands down to the slider's low end
// and up to its high end (steps of 0.02), a Twist from 0 to -0.5 and up to +0.5 (steps of 0.005).
//
// What can leap is the scroll's place, its turn and its size. At every step the last scroll's middle and a point
// half way out along it are carried through the picture into this step's ground, and into this step's own piece
// (the copy of it they fall in), and their distances taken to this step's two points, in reaches of the scroll.
// A step where either went more than FLAG reaches, or the reach changed by more than SIZE of itself, is done
// again in parts: a slide shows a part of the move in each, a leap all of it in one.
import { makeModel, parseSignature, setLen, setTw, rangeOf } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { buildClocks, clockDist } from '../src/clocks.js';
import { apply, inv, mul } from '../src/hyp.js';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const list = opt.only ? opt.only.split(',').map((s) => s.replace(/;/g, ',')) : precoded();
const LEN_STEP = 0.02, TW_STEP = 0.005, PARTS = Number(opt.parts) || 8, FLAG = 0.25, SIZE = 0.12;
const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
const snap = (m, before = null) => {
  const t = performance.now(), base = baseFluidDomain(m);
  if (!base || base.kind !== 'H') return null;
  const grp = tcGroup(base), set = buildClocks(grp, null, null, !!(base.rosette || base.hasFunnel));
  if (!set) return null;
  const P = picToDomMatrix(m, base).M, Q = inv(P);
  // (the scroll's middle and a point half way out along its own first direction, as the picture has them)
  const mid = onH(apply(Q, set.q)), arm = onH(apply(Q, set.lay([[0.5, 0]])[0]));
  return { set, P, Q, mid, arm, r: set.r, turn: set.turn, ms: performance.now() - t };
};
/** How far the scroll went from `prev` to `next`: [its middle, its arm] in reaches, and the change of its reach. */
const moveOf = (prev, next) => {
  const x = onH(apply(next.P, prev.mid)), y = onH(apply(next.P, prev.arm));
  const loc = tcLocate(next.set.tc, x), xh = onH(apply(loc.f, x)), yh = onH(apply(loc.f, y));
  return { mid: clockDist('H', xh, next.set.q) / next.r, arm: clockDist('H', yh, next.set.lay([[0.5, 0]])[0]) / next.r, size: Math.abs(next.r - prev.r) / prev.r };
};
const pathOf = (v0, lo, hi, step) => {
  const out = [];
  for (let v = v0 - step; v > lo + 1e-9; v -= step) out.push(v);
  out.push(lo);
  for (let v = lo + step; v < hi - 1e-9; v += step) out.push(v);
  out.push(hi);
  return out;
};
const sweep = (sig, id, what, split = null) => {
  const m = makeModel(parseSignature(sig));
  const read = () => m.st.cuts[id][what];
  const put = (v) => (what === 'len' ? setLen(m, Number(id), v) : setTw(m, Number(id), v));
  const v0 = read();
  if (!Number.isFinite(v0)) return null;
  const R = what === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const path = pathOf(v0, R.lo, R.hi, what === 'len' ? LEN_STEP : TW_STEP);
  let prev = snap(m), from = v0, moved = false;
  if (!prev) return null;
  const steps = [];
  path.forEach((v, k) => {
    const parts = split && split.has(k) ? PARTS : 1;
    let mid = 0, arm = 0, size = 0, ms = 0, lost = 0, turned = 0;
    for (let p = 1; p <= parts; p++) {
      put(from + ((v - from) * p) / parts);
      const next = snap(m, prev);
      if (!next) { lost++; continue; }
      const went = moveOf(prev, next);
      mid = Math.max(mid, went.mid); arm = Math.max(arm, went.arm); size = Math.max(size, went.size); ms = Math.max(ms, next.ms);
      if (Math.abs(next.turn - prev.turn) > 1e-9) turned++;
      prev = next;
    }
    if (Math.abs(read() - from) > 1e-12) moved = true;
    steps.push({ k, v, mid, arm, size, ms, lost, turned, r: prev.r });
    from = v;
  });
  return { steps, moved };
};

let jumps = 0, sweeps = 0, errors = 0, missing = 0;
const t0 = performance.now();
for (const sig of list) {
  let m0;
  try { m0 = makeModel(parseSignature(sig)); } catch (e) { continue; }
  if (m0.kind !== 'H') continue;
  for (const id of Object.keys(m0.st.cuts || {})) for (const what of ['len', 'tw']) {
    let first;
    try { first = sweep(sig, id, what); } catch (e) { console.log(sig.padEnd(9), 'cut', id, what, 'ERROR', String(e.message).slice(0, 120)); errors++; continue; }
    if (!first || !first.moved) continue;
    sweeps++;
    const flagged = first.steps.filter((s) => Math.max(s.mid, s.arm) > FLAG || s.size > SIZE);
    const leaps = [];
    if (flagged.length) {
      const fine = sweep(sig, id, what, new Set(flagged.map((s) => s.k)));
      for (const s of flagged) {
        const f = fine.steps[s.k], whole = Math.max(s.mid, s.arm), part = Math.max(f.mid, f.arm);
        // (a leap is all there in one part of the step; a slide is a part of it in each)
        if ((whole > FLAG && part > 0.6 * whole) || (s.size > SIZE && f.size > 0.6 * s.size)) leaps.push({ v: s.v, whole, part, size: s.size, sizePart: f.size, turned: s.turned });
      }
    }
    const worst = first.steps.reduce((a, s) => (Math.max(s.mid, s.arm) > Math.max(a.mid, a.arm) ? s : a), { mid: 0, arm: 0 });
    const slow = Math.max(...first.steps.map((s) => s.ms)), turns = first.steps.reduce((n, s) => n + s.turned, 0), lost = first.steps.reduce((n, s) => n + s.lost, 0);
    jumps += leaps.length;
    missing += lost;
    console.log(`${lost ? 'LOST ' : leaps.length ? 'LEAP ' : 'ok   '}${sig.padEnd(9)} cut ${id} ${what.padEnd(3)} ${String(first.steps.length).padStart(4)} steps; the most a step moved the scroll: ${Math.max(worst.mid, worst.arm).toFixed(2)} reaches; ${turns} turns of the scroll; ${slow.toFixed(0)} ms the slowest placing${lost ? `; ${lost} steps with no ground` : ''}${leaps.length ? ' — ' + leaps.slice(0, 4).map((l) => `at ${l.v.toFixed(3)}: ${l.whole.toFixed(2)} reaches (${l.part.toFixed(2)} in one part of ${PARTS}), size by ${(100 * l.size).toFixed(0)}%${l.turned ? ', turned' : ''}`).join('; ') + (leaps.length > 4 ? `; and ${leaps.length - 4} more` : '') : ''}`);
  }
}
console.log(`${sweeps} sweeps, ${jumps} leaps, ${missing} positions with no ground, ${errors} errors (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(jumps || missing || errors ? 1 : 0);
