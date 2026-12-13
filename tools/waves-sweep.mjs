#!/usr/bin/env node
// Brought on Fri 11 Dec 2026 from animated-groups-fable (standalone/fenchel-nielsen/tools, commit 1c654a52),
// unchanged: the move to this repository had left it out. "README" below is that folder's README.
// waves-sweep.mjs — every slider of every pre-coded surface, end to end, in the Ripples print: does a pebble leap?
//
//   node tools/waves-sweep.mjs [--only 3333,oo] [--out file.json]
//
// No browser: the pebbles are placed by src/waves.js as the page places them. Exits 1 on a leap, missing ground or
// exception. Made for his rule that nothing may jump while a slider moves (30 Nov 2026); the sweep of the Geodesics
// (tools/geodesics-sweep.mjs) is its model, and its steps are the same: a Length runs from where it stands down to
// the slider's low end and up to its high end (steps of 0.02), a Twist from 0 to -0.5 and up to +0.5 (steps of 0.005).
//
// A ring is drawn where the distance to a pebble is its radius, so what can leap is a pebble's place, how far its
// rings go, and how fast. At every step each pebble's place is carried through the picture into the ground of the
// step before and folded there, and its distance taken to the nearest old pebble of the same feature, or copy of one,
// in gaps between rings (what the eye measures a ring's move by). As a set: the frame a feature is read from may be
// another copy of it after a step, or its mirror image, and then the pebbles of a row change places with one another
// and nothing in the picture moves. A step where a pebble went more than FLAG gaps is done again in eight parts: a
// slide shows an eighth of the move in each part, a leap all of it in one, and more than three times what the steps
// beside it show. A pebble far out by the rim of a hyperbolic picture is not measured (a gap there is a part of a
// pixel). Apply the same gap and subdivision tests to a change in how far the rings go, or how far they
// would go at the new speed over a mean lifetime. A one-frame dip and recovery produces two large steps
// side by side, so compare these changes only with their subdivisions.
import fs from 'node:fs';
import { makeModel, parseSignature, setLen, setTw, rangeOf } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, foldPoint } from '../src/fluid-domain.js';
import { buildWaves, WAVE_TUNE } from '../src/waves.js';
import { apply, inv, mul } from '../src/hyp.js';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
// (in --only a comma parts the surfaces, so a signature's own comma is written ; there: 2;3;13)
const list = opt.only ? opt.only.split(',').map((s) => s.replace(/;/g, ',')) : precoded();
const LEN_STEP = 0.02, TW_STEP = 0.005, PARTS = 8, FLAG = 1.5;
/** Whether the picture shows the point q of a hyperbolic ground's plane at a size worth measuring: not out by the rim. */
const shown = (q) => { const k = 1 / (1 + q[2]), x = q[0] * k, y = q[1] * k; return x * x + y * y < 0.9; };
const distH = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1], dz = (dx * (a[0] + b[0]) + dy * (a[1] + b[1])) / (a[2] + b[2]); return 2 * Math.asinh(Math.sqrt(Math.max(0, 0.25 * (dx * dx + dy * dy - dz * dz)))); };
const classOf = (s) => `${s.kind}:${s.fi}:${s.from}`;
// (`before`: the snap this one follows, as the page hands a new set the one it takes the place of)
const snap = (m, before = null) => {
  const t = performance.now(), d = buildFluidDomain(m);
  if (!d) return null;
  const set = buildWaves(m, d, null, before ? before.set : null), by = new Map();
  for (const s of set.sites) { const k = classOf(s); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  const out = { d, set, by, gap: Math.max(1e-9, set.gap) };
  if (m.kind === 'H') { out.P = picToDomMatrix(m, d).M; out.Q = inv(out.P); }
  out.ms = performance.now() - t;
  return out;
};
/** How far the pebble `s` went between two placings, in gaps between rings; null where the picture does not show it at a size to measure. */
const moveOf = (kind, prev, next, s, olds) => {
  let best = Infinity;
  if (kind === 'H') {
    const q = foldPoint(prev.d, apply(mul(prev.P, next.Q), [s.P[0], s.P[1], Math.hypot(1, s.P[0], s.P[1])]), 96).q;
    if (!shown(q)) return null;
    for (const o of olds) for (const c of o.copies) best = Math.min(best, distH(q, c.p));
  } else if (kind === 'S') {
    for (const o of olds) for (const c of o.copies) best = Math.min(best, 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(s.P[0] - c.p[0], s.P[1] - c.p[1], s.P[2] - c.p[2]))));
  } else {
    // (both places in the plane; the group's images of the old one by the new lattice)
    const d = next.d, u1 = d.inv[0] * s.P[0] + d.inv[1] * s.P[1], v1 = d.inv[2] * s.P[0] + d.inv[3] * s.P[1], off = d.frieze ? 0.5 : 0;
    for (const o of olds) {
      const u0 = d.inv[0] * o.P[0] + d.inv[1] * o.P[1], v0 = d.inv[2] * o.P[0] + d.inv[3] * o.P[1];
      for (const sy of d.syms && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }]) {
        let du = sy.M[0] * u0 + sy.M[1] * (v0 + off) + sy.t[0] - u1, dv = sy.M[2] * u0 + sy.M[3] * (v0 + off) + sy.t[1] - (v1 + off);
        if (!d.rosette) du -= Math.round(du);
        if (!d.frieze && !d.rosette) dv -= Math.round(dv);
        best = Math.min(best, Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]));
      }
    }
  }
  return best / prev.gap;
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
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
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
    let worst = 0, worstName = '', born = 0, gone = 0, ms = 0, reach = 0, speed = 0, loop = 0, copies = 0, front = 0;
    for (let p = 1; p <= parts; p++) {
      put(from + ((v - from) * p) / parts);
      const next = snap(m, prev);
      // A missing domain is itself a failure. Do not compare two positions across the gap.
      if (!next) { lost++; prev = null; continue; }
      ms = Math.max(ms, next.ms);
      if (!prev) { prev = next; continue; }
      for (const [name, ss] of next.by) {
        const olds = prev.by.get(name);
        if (!olds) { born += ss.length; continue; }
        if (olds.length !== ss.length) { born += Math.max(0, ss.length - olds.length); gone += Math.max(0, olds.length - ss.length); }
        for (const s of ss) {
          const went = moveOf(kind, prev, next, s, olds);
          if (went !== null && went > worst) { worst = went; worstName = name; }
          front = Math.max(front, Math.min(...olds.map((o) => Math.abs(s.reach - o.reach))) / prev.gap);
          reach = Math.max(reach, Math.min(...olds.map((o) => rel(s.reach, o.reach))));
        }
      }
      for (const [name, olds] of prev.by) if (!next.by.has(name)) gone += olds.length;
      front = Math.max(front, Math.abs(next.set.speed - prev.set.speed) * WAVE_TUNE.life / prev.gap);
      speed = Math.max(speed, rel(next.set.speed, prev.set.speed));
      loop = Math.max(loop, rel(next.set.loop, prev.set.loop));
      copies = Math.max(copies, next.set.count);
      prev = next;
    }
    if (Math.abs(read() - from) > 1e-12) moved = true;
    steps.push({ k, v, worst, worstName, born, gone, ms, reach, speed, loop, copies, front, sites: prev?.set.sites.length ?? 0, part: prev?.set.part });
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
    const flagged = first.steps.filter((s) => s.worst > FLAG || s.front > FLAG);
    const jumps = [];
    let slides = 0;
    if (flagged.length) {
      const fine = sweep(sig, id, what, new Set(flagged.map((s) => s.k)));
      lost = Math.max(lost, fine.lost);
      for (const s of flagged) {
        const f = fine.steps[s.k];
        if (s.front > FLAG && f.front > 0.6 * s.front) jumps.push({ v: s.v, name: 'ring front', move: s.front, part: f.front });
        if (s.worst <= FLAG) continue;
        const beside = Math.max(s.k > 0 ? first.steps[s.k - 1].worst : 0, s.k + 1 < first.steps.length ? first.steps[s.k + 1].worst : 0);
        if (!(f.worst > 0.6 * s.worst) || s.worst <= 3 * beside) slides++;
        else jumps.push({ v: s.v, name: s.worstName, move: s.worst, part: f.worst, beside });
      }
    }
    const born = first.steps.reduce((n, s) => n + s.born, 0), gone = first.steps.reduce((n, s) => n + s.gone, 0);
    const worst = first.steps.reduce((a, s) => (s.worst > a.worst ? s : a), { worst: 0 });
    const most = (k) => Math.max(...first.steps.map((s) => s[k]));
    const sites = [Math.min(...first.steps.map((s) => s.sites)), most('sites')], least = Math.min(...first.steps.map((s) => s.part || 1));
    rows.push({ sig, kind: first.kind, id, what, n: first.n, lost, worst: worst.worst, worstAt: worst.v, worstName: worst.worstName, slides, jumps, born, gone, ms: most('ms'), front: most('front'), reach: most('reach'), speed: most('speed'), loop: most('loop'), copies: most('copies'), sites, part: least });
    console.log(sig.padEnd(9), first.kind, 'cut', String(id).padEnd(2), what.padEnd(3), String(first.n).padStart(4), 'steps | worst', worst.worst.toFixed(2) + 'g', '| slides', String(slides).padStart(3), '| LEAPS', jumps.length, '| born', born, 'gone', gone, '| pebbles', sites.join('-'), '| copies', most('copies'), '| reach', (100 * most('reach')).toFixed(1) + '%', 'speed', (100 * most('speed')).toFixed(1) + '%', '| part', least.toFixed(2), lost ? `| no ground at ${lost} steps` : '', '|', most('ms').toFixed(0) + 'ms',
      jumps.length ? ' ' + jumps.slice(0, 3).map((j) => `${what}=${j.v.toFixed(3)} ${j.name} ${j.move.toFixed(1)}g(${j.part.toFixed(1)})`).join('; ') : '');
  }
}
const done = rows.filter((r) => !r.error);
const sum = {
  surfaces: new Set(done.map((r) => r.sig)).size, sweeps: done.length, steps: done.reduce((n, r) => n + r.n, 0),
  errors: rows.filter((r) => r.error).length,
  withLeaps: done.filter((r) => r.jumps.length).length, leaps: done.reduce((n, r) => n + r.jumps.length, 0),
  leapSurfaces: [...new Set(done.filter((r) => r.jumps.length).map((r) => r.sig))],
  slides: done.reduce((n, r) => n + r.slides, 0), born: done.reduce((n, r) => n + r.born, 0), gone: done.reduce((n, r) => n + r.gone, 0),
  swapSurfaces: [...new Set(done.filter((r) => r.born || r.gone).map((r) => r.sig))],
  euclid: done.filter((r) => r.kind === 'E').length, hyperbolic: done.filter((r) => r.kind === 'H').length,
  worstFront: Math.max(0, ...done.map((r) => r.front)),
  worstMs: Math.max(0, ...done.map((r) => r.ms)), worstReach: Math.max(0, ...done.map((r) => r.reach)), worstSpeed: Math.max(0, ...done.map((r) => r.speed)), worstLoop: Math.max(0, ...done.map((r) => r.loop)),
  noGround: done.reduce((n, r) => n + r.lost, 0), mostCopies: Math.max(0, ...done.map((r) => r.copies)), scaled: [...new Set(done.filter((r) => r.part < 1).map((r) => r.sig))],
  sec: (performance.now() - t0) / 1000,
};
console.log('SUMMARY', JSON.stringify(sum));
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify({ sum, rows }, null, 1));
process.exit(sum.leaps || sum.noGround || sum.errors ? 1 : 0);
