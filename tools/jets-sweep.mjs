#!/usr/bin/env node
// Brought on Fri 11 Dec 2026 from animated-groups-fable (standalone/fenchel-nielsen/tools, commit 1c654a52),
// unchanged: the move to this repository had left it out. "README" below is that folder's README.
// jets-sweep.mjs — every slider of every pre-coded surface, end to end, in the Jets print: does a jet, or a well, jump?
//
//   node tools/jets-sweep.mjs [--only 3333,oo] [--out file.json]
//
// No browser: the jets are laid by src/jets.js as the page lays them. About twelve minutes for all the surfaces on
// the mini; a surface or two in seconds. Exits 1 on a jump, missing ground or exception. Made for his rule that nothing
// may jump while a slider moves (30 Nov 2026), which the Jets print's first run of this broke twice (README, "Jets").
// A Length runs from where it stands down to the slider's low end and up to its high end (steps of 0.02); a Twist
// from 0 to -0.5 and up to +0.5 (steps of 0.005). At every step each jet that keeps its name is carried through the
// picture into the domain of the step before, folded there, and its distance to the old jet's nearest copy taken, in
// nozzle radii. A step where a jet went more than 1 radius is done again in eight parts: a slide shows an eighth of
// the move in each part, a jump shows all of it in one. A jump of a jet that did not move in the fluid's own tile is
// the carry's, not the jet's (the map from one tile to the next through the picture, which the ink goes by too): it
// is counted apart, as a "carry". The wells (the discs of ink on the cone points and corners and up the cusps, since
// Fri 4 Dec 2026) go through the same, each against its own radius: a row counts them with the jets.
import fs from 'node:fs';
import { makeModel, parseSignature, setLen, setTw, rangeOf } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, foldPoint, nearbySplatCopies } from '../src/fluid-domain.js';
import { buildJets } from '../src/jets.js';
import { apply, inv, mul, dist as distH } from '../src/hyp.js';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
// (in --only a comma parts the surfaces, so a signature's own comma is written ; there: 2;3;13)
const list = opt.only ? opt.only.split(',').map((s) => s.replace(/;/g, ',')) : precoded();
const LEN_STEP = 0.02, TW_STEP = 0.005, PARTS = 8, FLAG = 1.0;

const snap = (m) => {
  const t = performance.now(), d = buildFluidDomain(m);
  if (!d) return null;
  // (a well has no way it blows, and its place is its first copy's)
  const set = buildJets(m, d), wells = (set.wells || []).map((w) => ({ name: w.name, radius: w.radius, well: true, ahead: [0, 0], q: w.copies && w.copies[0] ? w.copies[0].q : null, uv: w.uv || null })).filter((w) => w.q || w.uv);
  const out = { d, set, by: new Map([...set.jets, ...wells].map((j) => [j.name, j])) };
  if (m.kind === 'H') { out.P = picToDomMatrix(m, d).M; out.Q = inv(out.P); }
  out.ms = performance.now() - t;
  return out;
};
/** How far the jet went between two layings, in the old jet's radii. */
const moveOf = (kind, prev, next, jNew, jOld) => {
  if (kind === 'H') {
    // (against every copy of the old jet near the domain, not only the twelve the engine draws: beside a short
    // waist there are more than twelve, and the nearest may not be among those)
    const q = foldPoint(prev.d, apply(mul(prev.P, next.Q), jNew.q)).q;
    if (!jOld.all) jOld.all = nearbySplatCopies(prev.d, jOld.q, jOld.ahead, jOld.radius, 600);
    let best = Infinity; for (const c of jOld.all) best = Math.min(best, distH(q, c.q));
    return best / Math.max(jOld.radius, 1e-9);
  }
  // (the old jet's place in the plane, by the old lattice; then in the new lattice's own coordinates)
  const d = next.d, o = prev.d, off = (x) => (x.frieze ? 0.5 : 0), [u1, v1] = jNew.uv;
  const X = [jOld.uv[0] * o.e1[0] + (jOld.uv[1] - off(o)) * o.e2[0], jOld.uv[0] * o.e1[1] + (jOld.uv[1] - off(o)) * o.e2[1]];
  const u0 = d.inv[0] * X[0] + d.inv[1] * X[1], v0 = off(d) + d.inv[2] * X[0] + d.inv[3] * X[1];
  let best = Infinity;
  for (const s of d.syms && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }]) {
    let du = s.M[0] * u0 + s.M[1] * v0 + s.t[0] - u1, dv = s.M[2] * u0 + s.M[3] * v0 + s.t[1] - v1;
    du -= Math.round(du); if (!d.frieze) dv -= Math.round(dv);
    best = Math.min(best, Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]));
  }
  return best / Math.max(jOld.radius, 1e-9);
};
/** The values a slider goes through: from where it stands to its low end, then to its high end. */
const pathOf = (v0, lo, hi, step) => {
  const out = [];
  for (let v = v0 - step; v > lo + 1e-9; v -= step) out.push(v);
  out.push(lo);
  for (let v = lo + step; v < hi - 1e-9; v += step) out.push(v);
  out.push(hi);
  return out;
};
/** One sweep. `split` is a set of step indices to do in PARTS parts. Returns the steps' records. */
const sweep = (sig, id, what, split = null) => {
  const m = makeModel(parseSignature(sig)), kind = m.kind;
  const read = () => (kind === 'H' ? m.st.cuts[id][what] : m.st[what]);
  const put = (v) => (what === 'len' ? setLen(m, Number(id), v) : setTw(m, Number(id), v));
  const v0 = read();
  if (!Number.isFinite(v0)) return null;
  const R = what === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const path = pathOf(v0, R.lo, R.hi, what === 'len' ? LEN_STEP : TW_STEP);
  let prev = snap(m), from = v0;
  if (!prev) return null;
  const steps = [];
  let moved = false, lost = 0;
  path.forEach((v, k) => {
    const parts = split && split.has(k) ? PARTS : 1;
    let worst = 0, worstName = '', worstStill = 0, born = [], gone = [], width = 0, ms = 0, jetsMove = new Map();
    for (let p = 1; p <= parts; p++) {
      put(from + ((v - from) * p) / parts);
      const next = snap(m);
      // A missing domain is itself a failure. Do not compare two positions across the gap.
      if (!next) { lost++; prev = null; continue; }
      ms = Math.max(ms, next.ms);
      if (!prev) { prev = next; continue; }
      for (const [name, j] of next.by) {
        const o = prev.by.get(name);
        if (!o) { born.push(name); continue; }
        const rel = moveOf(kind, prev, next, j, o);
        if (rel > (jetsMove.get(name) || 0)) jetsMove.set(name, rel);
        // (how far the same jet went in the fluid's own domain, with no carrying through the picture)
        if (rel > worst) { worst = rel; worstName = name; worstStill = kind === 'H' ? distH(j.q, o.q) / Math.max(o.radius, 1e-9) : rel; }
        width = Math.max(width, Math.abs(j.radius - o.radius) / o.radius);
      }
      for (const name of prev.by.keys()) if (!next.by.has(name)) gone.push(name);
      prev = next;
    }
    if (Math.abs(read() - from) > 1e-12) moved = true;
    steps.push({ k, v, worst, worstName, worstStill, born, gone, width, ms, jets: prev?.set.jets.length ?? 0, wells: prev?.set.wells?.length ?? 0, at: read() });
    from = v;
  });
  return { sig, id, what, kind, steps, moved, lost, n: path.length };
};

const rows = [], t0 = performance.now();
for (const sig of list) {
  let m0;
  try { m0 = makeModel(parseSignature(sig)); } catch (e) { console.log(sig, 'ERROR', e.message); continue; }
  if (m0.kind !== 'H' && m0.kind !== 'E') continue;
  const ids = m0.kind === 'H' ? Object.keys(m0.st.cuts || {}) : ['0'];
  for (const id of ids) for (const what of ['len', 'tw']) {
    let first;
    try { first = sweep(sig, id, what); } catch (e) { console.log(sig.padEnd(9), 'cut', id, what, 'ERROR', e.message); rows.push({ sig, id, what, error: e.message }); continue; }
    if (!first || !first.moved) continue;                       // (no such slider on this surface)
    let lost = first.lost;
    const flagged = first.steps.filter((s) => s.worst > FLAG);
    let jumps = [], slides = 0, carries = [];
    if (flagged.length) {
      const fine = sweep(sig, id, what, new Set(flagged.map((s) => s.k)));
      lost = Math.max(lost, fine.lost);
      for (const s of flagged) {
        const f = fine.steps[s.k];
        // (in eight parts a slide shows about an eighth of the move in its largest part; a jump shows all of it)
        // (and a jump of a jet that did not move in the fluid's own domain is the carry's, not the jet's: the map
        // from one domain to the next through the picture, which the fluid's ink goes by as well)
        if (!(f.worst > 0.6 * s.worst)) slides++;
        else if (f.worstStill < 0.25 && s.worstStill < 0.25) carries.push({ v: s.v, name: s.worstName, move: s.worst, part: f.worst });
        else jumps.push({ v: s.v, name: s.worstName, move: s.worst, part: f.worst, still: f.worstStill });
      }
    }
    const born = first.steps.reduce((n, s) => n + s.born.length, 0), gone = first.steps.reduce((n, s) => n + s.gone.length, 0);
    const worst = first.steps.reduce((a, s) => (s.worst > a.worst ? s : a), { worst: 0 });
    const width = Math.max(...first.steps.map((s) => s.width)), ms = Math.max(...first.steps.map((s) => s.ms));
    const jets = [Math.min(...first.steps.map((s) => s.jets)), Math.max(...first.steps.map((s) => s.jets))];
    const wells = [Math.min(...first.steps.map((s) => s.wells)), Math.max(...first.steps.map((s) => s.wells))];
    const isWell = (n) => n.startsWith('well:');
    const bornW = first.steps.reduce((n, s) => n + s.born.filter(isWell).length, 0), goneW = first.steps.reduce((n, s) => n + s.gone.filter(isWell).length, 0);
    const row = { sig, kind: first.kind, id, what, n: first.n, lost, worst: worst.worst, worstAt: worst.v, worstName: worst.worstName, slides, jumps, carries, born, gone, bornW, goneW, width, ms, jets, wells,
      events: first.steps.filter((s) => s.born.length || s.gone.length).map((s) => ({ v: s.v, born: s.born, gone: s.gone })) };
    rows.push(row);
    console.log(sig.padEnd(9), first.kind, 'cut', String(id).padEnd(2), what.padEnd(3), String(first.n).padStart(4), 'steps | worst', worst.worst.toFixed(2) + 'r', '| slides', String(slides).padStart(3), '| JUMPS', jumps.length, '| carry', carries.length, '| born', born, 'gone', gone, '| width', (100 * width).toFixed(0) + '%', '| jets', jets.join('-'), 'wells', wells.join('-'), lost ? `| no ground at ${lost} steps` : '', '|', ms.toFixed(0) + 'ms',
      jumps.length ? ' ' + jumps.slice(0, 3).map((j) => `${what}=${j.v.toFixed(3)} ${j.name} ${j.move.toFixed(1)}r(${j.part.toFixed(1)})`).join('; ') : '');
  }
}
const done = rows.filter((r) => !r.error);
const sum = {
  surfaces: new Set(done.map((r) => r.sig)).size, sweeps: done.length, steps: done.reduce((n, r) => n + r.n, 0),
  errors: rows.filter((r) => r.error).length,
  noGround: done.reduce((n, r) => n + r.lost, 0),
  withJumps: done.filter((r) => r.jumps.length).length, jumps: done.reduce((n, r) => n + r.jumps.length, 0),
  withSwaps: done.filter((r) => r.born || r.gone).length, born: done.reduce((n, r) => n + r.born, 0), gone: done.reduce((n, r) => n + r.gone, 0),
  bornWells: done.reduce((n, r) => n + r.bornW, 0), goneWells: done.reduce((n, r) => n + r.goneW, 0), wellJumps: done.reduce((n, r) => n + r.jumps.filter((j) => j.name.startsWith('well:')).length, 0),
  swapSurfaces: [...new Set(done.filter((r) => r.born || r.gone).map((r) => r.sig))],
  jumpSurfaces: [...new Set(done.filter((r) => r.jumps.length).map((r) => r.sig))],
  slides: done.reduce((n, r) => n + r.slides, 0), carries: done.reduce((n, r) => n + r.carries.length, 0), carrySurfaces: [...new Set(done.filter((r) => r.carries.length).map((r) => r.sig))],
  euclid: done.filter((r) => r.kind === 'E').length, hyperbolic: done.filter((r) => r.kind === 'H').length, worstMs: Math.max(0, ...done.map((r) => r.ms)), worstWidth: Math.max(0, ...done.map((r) => r.width)),
  sec: (performance.now() - t0) / 1000,
};
console.log('SUMMARY', JSON.stringify(sum));
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify({ sum, rows }, null, 1));
process.exit(sum.jumps || sum.noGround || sum.errors ? 1 : 0);
