#!/usr/bin/env node
// spacetime-1d.mjs — a model written for this page: the space-time groups of one dimension. A motion of the (x, t) plane
// is [s, a, e, b]: (x, t) ↦ (s x + a, e t + b), on a torus of grid steps. A finite group of such motions is named among
// the 13 groups of Xu and Wu (arXiv:1703.03388) by its point group, its lattice (centred or not) and whether its
// reflections are mirrors or glides. Then:
//   1  the classifier names sampled fields whose groups are known by construction (a self-test), a standing wave, and
//      Xu and Wu's printed example (found by brute force: every motion of the torus that leaves the field as it is);
//   2  every timing of the line's two walls (the group D∞ = ⟨a, b | a², b²⟩) and of one slide (Z), in quarters of the
//      period, and the group each makes; how many the walls reach and how many more the slide; which of the 13 are
//      reached and which never are.
// Nothing here comes from the app.
//
//   node docs/reports/time-reversal/code/models/spacetime-1d.mjs [--check | --write]      (under a second)
import { model } from './lib.mjs';

const mod = (x, n) => ((x % n) + n) % n;
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const ALL = ['P1', 'P2', 'Pm_x', 'Pm_t', 'P2m_xm_t', 'Pg_x', 'Pg_t', 'P2g_xg_t', 'P2m_xg_t', 'P2g_xm_t', 'Cm_x', 'Cm_t', 'C2m_xm_t'];

/** The name of a finite group of motions of the NX × NT torus. */
function classify(els, NX, NT) {
  const pts = new Set(els.map(([s, , e]) => `${s},${e}`));
  const lat = els.filter(([s, , e]) => s === 1 && e === 1).map(([, a, , b]) => [a, b]);
  const inLat = (a, b) => lat.some(([x, y]) => x === mod(a, NX) && y === mod(b, NT));
  let A = NX; for (let a = 1; a < NX; a++) if (inLat(a, 0)) { A = a; break; }
  let B = NT; for (let b = 1; b < NT; b++) if (inLat(0, b)) { B = b; break; }
  const centred = A % 2 === 0 && B % 2 === 0 && inLat(A / 2, B / 2);
  const mirrorX = els.some(([s, , e, b]) => s === -1 && e === 1 && b === 0);   // a line x = const held still
  const mirrorT = els.some(([s, a, e]) => s === 1 && e === -1 && a === 0);     // a line t = const held still
  const xRef = pts.has('-1,1'), tRef = pts.has('1,-1'), half = pts.has('-1,-1');
  if (!xRef && !tRef) return half ? 'P2' : 'P1';
  if (xRef && !tRef) return centred ? 'Cm_x' : mirrorX ? 'Pm_x' : 'Pg_x';
  if (!xRef && tRef) return centred ? 'Cm_t' : mirrorT ? 'Pm_t' : 'Pg_t';
  return centred ? 'C2m_xm_t' : `P2${mirrorX ? 'm_x' : 'g_x'}${mirrorT ? 'm_t' : 'g_t'}`;
}
/** Every motion of the torus that leaves a sampled field as it is. */
function symmetries(u, N) {
  const els = [];
  for (const s of [1, -1]) for (const e of [1, -1]) for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    let ok = true;
    for (let i = 0; i < N && ok; i++) for (let j = 0; j < N; j++) {
      if (Math.abs(u[mod(s * i + a, N)][mod(e * j + b, N)] - u[i][j]) > 1e-9) { ok = false; break; }
    }
    if (ok) els.push([s, a, e, b]);
  }
  return els;
}
/** The group the given motions make on the NX × NT torus. */
function closure(gens, NX, NT) {
  const key = (g) => g.join(',');
  const mul = ([s1, a1, e1, b1], [s2, a2, e2, b2]) => [s1 * s2, mod(s1 * a2 + a1, NX), e1 * e2, mod(e1 * b2 + b1, NT)];
  const els = [[1, 0, 1, 0]], seen = new Set([key(els[0])]);
  for (let i = 0; i < els.length; i++) for (const g of gens) {
    const h = mul(els[i], g);
    if (!seen.has(key(h))) { seen.add(key(h)); els.push(h); }
  }
  return els;
}

await model('spacetime-1d', 'the 13 space-time groups of one dimension, and the ones a timing reaches (a model written for this page)', (put, note) => {
  // 1. sampled fields on a 24 × 24 torus (x and t each one period long)
  const N = 24, k = 2 * Math.PI, C = Math.cos, S = Math.sin;
  const field = (f) => classify(symmetries(Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => f(i / N, j / N))), N), N, N);
  const built = [
    ['P1', (x, t) => C(k * x - k * t) + 0.6 * C(2 * k * x + 0.3) + 0.4 * S(k * x + 2 * k * t + 1.1) + 0.3 * C(k * t + 0.5)],
    ['P2', (x, t) => C(k * x - k * t) + 0.6 * C(2 * k * x + k * t) + 0.4 * C(k * x + 2 * k * t)],
    ['Pm_x', (x, t) => C(k * x) * (C(k * t) + 0.5 * S(2 * k * t)) + 0.5 * C(2 * k * x) * S(k * t + 0.7)],
    ['Pm_t', (x, t) => C(k * t) * (C(k * x) + 0.5 * S(2 * k * x)) + 0.5 * C(2 * k * t) * S(k * x + 0.7)],
    ['Pg_x', (x, t) => C(k * x) * C(2 * k * t + 0.3) + S(k * x) * C(k * t + 0.5) + 0.5 * S(2 * k * x) * S(3 * k * t + 0.2)],
    ['Pg_t', (x, t) => C(k * x + 0.4) * S(k * t) + 0.6 * C(2 * k * x + 0.9) * C(2 * k * t) + 0.4 * C(3 * k * x + 0.2) * S(2 * k * t)],
    ['P2m_xm_t', (x, t) => C(k * x) * C(k * t) + 0.5 * C(2 * k * x) * C(3 * k * t) + 0.3 * C(k * x) * C(2 * k * t)],
    ['P2g_xm_t', (x, t) => (S(k * x) + 0.5 * S(2 * k * x)) * C(k * t) + (0.7 * C(k * x) + 0.3 * C(3 * k * x)) * C(2 * k * t)],
    ['P2g_xg_t', (x, t) => S(k * x) * S(k * t) + 0.6 * C(k * x) * S(2 * k * t) + 0.4 * S(2 * k * x) * C(k * t) + 0.3 * C(2 * k * x) * C(2 * k * t)],
    ['Cm_x', (x, t) => C(k * x) * C(k * t + 0.3) + 0.5 * C(2 * k * x) * S(2 * k * t + 0.8) + 0.4 * C(k * x) * S(3 * k * t + 0.2) + 0.3 * C(2 * k * x)],
    ['Cm_t', (x, t) => C(k * x + 0.3) * C(k * t) + 0.5 * S(2 * k * x + 0.8) * C(2 * k * t) + 0.4 * C(3 * k * x + 0.2) * C(k * t) + 0.3 * C(2 * k * x + 1.1)],
    ['C2m_xm_t', (x, t) => C(k * x) * C(k * t) + 0.5 * C(2 * k * x) * C(2 * k * t) + 0.3 * C(3 * k * x) * C(k * t)],
  ];
  const right = built.filter(([name, f]) => field(f) === name).length;
  note(`self-test: ${right} of ${built.length} fields built with a known group are named as built`);
  if (right !== built.length) throw new Error('the classifier misnames a field built with a known group');
  put('standing', field((x, t) => C(k * x) * C(k * t)), 'a standing wave cos kx cos ωt: its group');
  put('xuwu', field((x, t) => S(k * t) * C(k * x) + C(k * t)), 'Xu and Wu\'s printed example, sin ωt cos kx + cos ωt: its group');

  // 2. timings of the line's walls and of one slide, offsets in quarters of the period (a ring 8 steps long, T = 12 steps)
  const L = 8, m = 4, q = 3, NT = m * q, reached = new Map();
  const walls = (ea, eb, ta, tb) => {
    const delta = mod(ta + ea * tb, m), n = ea * eb < 0 ? 2 : m / gcd(m, delta), NX = 2 * n * L;
    return classify(closure([[-1, 0, ea, ta * q], [-1, L, eb, tb * q]], NX, NT), NX, NT);
  };
  const timings = [];
  for (const ea of [1, -1]) for (const eb of [1, -1]) for (let ta = 0; ta < m; ta++) for (let tb = 0; tb < m; tb++) {
    if (mod((1 + ea) * ta, m) || mod((1 + eb) * tb, m)) continue;   // a² = 1 and b² = 1 must keep time
    const name = walls(ea, eb, ta, tb);
    timings.push({ ea, eb, ta, tb, name });
    reached.set(name, true);
  }
  const slide = (ec, tc) => {
    const n = ec > 0 ? m / gcd(m, tc) : 2, NX = 2 * n * L;
    return classify(closure([[1, L, ec, tc * q]], NX, NT), NX, NT);
  };
  const slides = { keep: new Set(), turn: new Set() };
  for (const ec of [1, -1]) for (let tc = 0; tc < m; tc++) {
    const name = slide(ec, tc);
    slides[ec > 0 ? 'keep' : 'turn'].add(name);
    reached.set(name, true);
  }
  const one = (rows) => { const s = new Set(rows.map((r) => r.name)); if (s.size !== 1) throw new Error(`a row of the table names ${[...s]}`); return [...s][0]; };
  const half = m / 2;
  put('keep.00', walls(1, 1, 0, 0), 'two walls keeping time, offsets 0 and 0');
  put('keep.0h', one(timings.filter((r) => r.ea > 0 && r.eb > 0 && r.ta + r.tb === half)), 'two walls keeping time, offsets 0 and half a period (either way round)');
  put('keep.hh', walls(1, 1, half, half), 'two walls keeping time, offsets half a period and half a period');
  put('turn.0', one(timings.filter((r) => r.ea * r.eb < 0 && (r.ea > 0 ? r.ta : r.tb) === 0)), 'one wall turning time round (any offset), the other keeping time at offset 0');
  put('turn.h', one(timings.filter((r) => r.ea * r.eb < 0 && (r.ea > 0 ? r.ta : r.tb) === half)), 'one wall turning time round (any offset), the other keeping time at half a period');
  put('turn.both', one(timings.filter((r) => r.ea < 0 && r.eb < 0)), 'both walls turning time round, any offsets');
  put('slide', `${[...slides.keep].join()} or ${[...slides.turn].join()}`, 'one slide, keeping time (any offset) or turning it round');
  const got = ALL.filter((x) => reached.has(x)), never = ALL.filter((x) => !reached.has(x));
  const byWalls = new Set(timings.map((r) => r.name)), bySlide = [...slides.keep, ...slides.turn].filter((x) => !byWalls.has(x));
  put('walls.reach', String(byWalls.size), `how many of the ${ALL.length} groups the timings of two walls (the group D∞) reach (${[...byWalls].join(', ')})`);
  put('slide.more', String(new Set(bySlide).size), `how many more a slide alone reaches (${[...new Set(bySlide)].join(', ')})`);
  put('reached', String(got.length), `how many of Xu and Wu's ${ALL.length} groups the timings of the line reach (${got.join(', ')})`);
  put('never', never.join(', '), 'the groups no timing reaches');
  note(`the ones never reached are exactly those with a pure time mirror m_t: ${never.every((x) => /m_t/.test(x)) && got.every((x) => !/m_t/.test(x)) ? 'yes' : 'NO'}`);
});
