#!/usr/bin/env node
// measure.mjs — the numbers the tutorial quotes, measured on the engine as it stands.
//
//   node tenet/lab/measure.mjs             all of them, one part after another: about seven minutes of one processor
//   node tenet/lab/measure.mjs stir odds   only the parts whose names begin so; the rest of numbers.json stays
//
// Every part runs in a process of its own and its name is its place in numbers.json. Lengths are in units of the plane (half
// the stage; a jet is .2 wide), times in seconds, `ms` is processor time. The same seeds give the same arrangements every time.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LIP, MEDIA, flowAt, rounds, sliceOf, solve } from '../engine/vortex.js';
import { PRESETS, T, filmChoice, filmKey, fresh, why } from '../stage/model.js';
import { filmmaker } from '../stage/solver.js';
import { checkOnVortex, spectral } from './spectral.mjs';

const OUT = fileURLToPath(new URL('./numbers.json', import.meta.url));

// ---- tools
export function random(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sorted = (a) => [...a].sort((x, y) => x - y);
const median = (a) => { const b = sorted(a), h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
/** A number to so many digits that mean something. */
const digits = (v, n = 2) => (Array.isArray(v) ? v.map((w) => digits(w, n)) : Math.abs(v) < 1e-16 ? 0 : Number.isFinite(v) ? +v.toPrecision(n) : v);
const places = (v, n = 3) => (Array.isArray(v) ? v.map((w) => places(w, n)) : +v.toFixed(n));
const timed = (f) => { const a = process.cpuUsage(), out = f(), b = process.cpuUsage(a); return [out, (b.user + b.system) / 1000]; };

/** Two to six jets anywhere within .85 of the middle, at any angle and any moment, running any way in time but never all the
 *  same way (or all forward, when `way` is 1). */
export function arrangement(k, way = null) {
  const rnd = random(1000 + k), n = 2 + (k % 5), jets = [];
  while (jets.length < n) {
    const x = 1.7 * rnd() - 0.85, y = 1.7 * rnd() - 0.85;
    if (Math.hypot(x, y) <= 0.85) jets.push({ x, y, angle: 2 * Math.PI * rnd(), phase: rnd(), time: way });
  }
  if (way === null) do for (const j of jets) j.time = Math.floor(3 * rnd()) - 1; while (jets.every((j) => j.time === jets[0].time));
  return jets;
}
const HUNDRED = Array.from({ length: 100 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 100), a = 2.4 * i; return [r * Math.cos(a), r * Math.sin(a)]; }); // places spread over the disc

/** A drop carried by the flow from slice m to slice n of a film, either way in time, two slices to a step (the classic fourth order).
 *  Forward and backward ink are both carried so. In a loop the slices may run past the end. */
export function carry(film, [x, y], m, n) {
  const { K, T, loop } = film.setup, way = n < m ? -1 : 1, h = way * 2 * T / K;
  const flow = (at, px, py) => flowAt(film, loop ? ((at % K) + K) % K : at, px, py)[0];
  for (; (n - m) * way > 0; m += 2 * way) {
    const a = flow(m, x, y), b = flow(m + way, x + h * a[0] / 2, y + h * a[1] / 2), c = flow(m + way, x + h * b[0] / 2, y + h * b[1] / 2), d = flow(m + 2 * way, x + h * c[0], y + h * c[1]);
    x += h * (a[0] + 2 * b[0] + 2 * c[0] + d[0]) / 6; y += h * (a[1] + 2 * b[1] + 2 * c[1] + d[1]) / 6;
  }
  return [x, y];
}
/** How far the blobs of one kind in slice m of a film are from the same blobs in slice n of another: the farthest, and the sum and the mean by
 *  strength. `dir` 1: the forward ones, −1: the backward ones. Weaker ones than `least` do not count. */
export function apart(a, b, dir, m, n = m, least = 0) {
  const own = (film, k) => { const { blobs, forward } = sliceOf(film, k), all = [...(dir > 0 ? blobs.subarray(0, 4 * forward) : blobs.subarray(4 * forward))]; return all.filter((_, i) => Math.abs(all[i - (i % 4) + 2]) >= least); };
  const p = own(a, m), q = own(b, n);
  if (p.length !== q.length) throw new Error('not the same blobs');
  let most = 0, sum = 0, weight = 0;
  for (let i = 0; i < p.length; i += 4) {
    const d = Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1]), w = Math.abs(p[i + 2]);
    most = Math.max(most, d); sum += w * d; weight += w;
  }
  return { most, sum, weight };
}
/** The same over many slices, a list of [m, n]. */
export function parted(a, b, at, dirs = [1, -1], least = 0) {
  const rows = at.flatMap(([m, n = m]) => dirs.map((dir) => apart(a, b, dir, m, n, least))), all = (key) => rows.reduce((v, r) => v + r[key], 0);
  return { most: Math.max(0, ...rows.map((r) => r.most)), mean: all('weight') ? all('sum') / all('weight') : 0 };
}
const READY = Object.keys(PRESETS), each = (f) => Object.fromEntries(READY.map((id) => [id, f(fresh(id), id)]));
const slices = (film, every = 1) => Array.from({ length: Math.floor(film.setup.K / every) + 1 }, (_, i) => i * every);

// ---- settle: how many sweeps a film takes, and how much it still changes, sweep by sweep
/** Of a draft: a finer film begins with it. `mixed` is as the engine does it, `plain` hands the last films on as they are. */
const FEW = 48;
const curve = (id) => {
  const s = fresh(id), choice = filmChoice(s, true), mixed = solve(s.jets, { ...choice, tol: 1e-9, rounds: 1 });
  return { plain: digits(repeated(s.jets, choice, FEW)), mixed: digits(mixed.record.slice(0, FEW)) };
};
/** Plain repetition, the last films handed on as they are: how much they still change, sweep by sweep, until that is less than `tol`.
 *  With every change taken for small enough the engine sweeps once and stops. It begins with nothing, as the page's film does. */
const repeated = (jets, choice, most, tol = 0) => {
  const record = [];
  for (let f = solve(jets, { ...choice, tol: Infinity }); record.push(f.record[0]) < most && record.at(-1) >= tol;) f = solve(jets, { ...choice, tol: Infinity, near: f.end });
  return record;
};
const sweeps = () => each((s) => {
  const [draft, film] = [true, false].map((d) => solve(s.jets, filmChoice(s, d)));
  return { draft: draft.record.length, film: film.record.length, blur: film.blur, settled: film.settled };
});
/** The other fluids and shapes of time, for every ready arrangement: the blur its film was left with, null where none settled. */
const others = () => each((s) => Object.fromEntries(FLUIDS.filter(([medium, wrap]) => !why({ medium }, 'wrap', wrap)).map(([medium, wrap]) => {
  const film = solve(s.jets, filmChoice({ ...s, medium, wrap }));
  return [`${medium}.${wrap}`, film.settled ? film.blur : null];
})));
const FLUIDS = ['water', 'ideal', 'honey'].flatMap((medium) => ['take', 'loop'].map((wrap) => [medium, wrap]));

// ---- odds: how often a random arrangement finds one flow for both kinds, and how blurred the others stay
const OF = 40, TOL = 1e-3;
const odds = (medium, loop) => {
  const runs = Array.from({ length: OF }, (_, k) => {
    const [film, ms] = timed(() => solve(arrangement(k), { medium, loop, T, slices: 96 })), cold = film.record.findIndex((v) => v < TOL);
    return { ...film, ms, sweeps: film.record.length, cold: !film.blur && film.settled && cold >= 0 && cold < 60, jets: arrangement(k).length };
  });
  const blur = {}, left = runs.filter((f) => f.settled);
  for (const f of left) blur[f.blur] = (blur[f.blur] ?? 0) + 1;
  const one = left.filter((f) => !f.blur), say = (of, key) => { const v = sorted(of.map((f) => f[key])); return v.length ? { median: Math.round(median(v)), most: Math.round(v.at(-1)) } : null; };
  return {
    one: one.length, atOnce: one.filter((f) => f.cold).length, blurred: left.length - one.length, none: OF - left.length,
    // the blur a film is left with, and how many films
    blur: Object.entries(blur).map(([b, n]) => [+b, n]).sort((a, b) => a[0] - b[0]),
    byJets: [2, 3, 4, 5, 6].map((n) => [n, one.filter((f) => f.jets === n).length, runs.filter((f) => f.jets === n).length]), // jets, one flow, all
    sweeps: say(runs, 'sweeps'), sweepsOne: say(one, 'sweeps'), ms: say(runs, 'ms'), msOne: say(one, 'ms'),
  };
};

/** The same films by plain repetition: how many of them settle, and in how many sweeps at most. */
const PLAIN = 100;
const plainly = (medium, loop) => {
  const settled = Array.from({ length: OF }, (_, k) => repeated(arrangement(k), { medium, loop, T, slices: 96 }, PLAIN, TOL)).filter((r) => r.at(-1) < TOL);
  return { sweeps: PLAIN, settled: settled.length, most: Math.max(...settled.map((r) => r.length)) };
};

// ---- moved: how far each kind is carried off the way it would take without the other
const moved = () => each((s) => {
  const choice = filmChoice(s), film = solve(s.jets, choice), at = slices(film, 2).map((m) => [m]), alone = [1, -1].map((dir) => solve(s.jets.filter((j) => j.time !== -dir).map((j) => ({ ...j, time: dir })), choice));
  const [forward, backward] = [1, -1].map((dir, w) => parted(film, alone[w], at, [dir])), say = (v) => ({ mean: places(v.mean), most: places(v.most) }), mean_ = (forward.mean + backward.mean) / 2;
  return { mean: places(mean_), widths: places(mean_ / (2 * LIP), 2), forward: say(forward), backward: say(backward) }; // `widths`: the mean, in widths of a jet
});

// ---- area: no two drops ever stand in one place. The flow only turns and stretches the fluid, so a small triangle of drops keeps its
// area whatever becomes of it; and a drop taken through the film and back again is where it was
const SMALL = 1e-6;
/** What becomes of a very small triangle that starts at a place: how its area changes and how far it is stretched. It is drawn small anew at
 *  each step, for the flow soon makes a long bent thread of it, and three drops do not show that. */
export function triangle(film, at, from, to) {
  let [a, b, c, d] = [1, 0, 0, 1], area = 1;
  for (let m = from, way = Math.sign(to - from), p = at; m !== to; m += 2 * way) {
    const [o, x, y] = [[0, 0], [SMALL, 0], [0, SMALL]].map(([u, v]) => carry(film, [p[0] + u, p[1] + v], m, m + 2 * way));
    const [e, f, g, h] = [x[0] - o[0], y[0] - o[0], x[1] - o[1], y[1] - o[1]].map((v) => v / SMALL);
    [a, b, c, d] = [e * a + f * c, e * b + f * d, g * a + h * c, g * b + h * d]; area *= e * h - f * g; p = o;
  }
  const sum = a * a + b * b + c * c + d * d; // the longest a side has become
  return { area, stretch: Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * area * area))) / 2) };
}
const area = () => each((s) => {
  const film = solve(s.jets, filmChoice(s)), { K } = film.setup, some = HUNDRED.filter((_, i) => i % 2), all = some.map((p) => triangle(film, p, 0, K));
  const back = some.map((p) => { const q = carry(film, carry(film, p, 0, K), K, 0); return Math.hypot(p[0] - q[0], p[1] - q[1]); });
  return { drops: some.length, change: digits(Math.max(...all.map((t) => Math.abs(t.area - 1))), 1), back: { median: digits(median(back), 1), most: digits(Math.max(...back), 1) }, stretch: { median: digits(median(all.map((t) => t.stretch))), most: digits(Math.max(...all.map((t) => t.stretch))) } };
});

// ---- draft: how far a draft is from the film that takes its place
/** Where ink leaves its mouths: a place across the lips and the slice of the film, for each jet and each way it runs. */
export function mouths(jets, { K, ...setup }, every = 0.15) {
  const out = [];
  for (const j of jets) for (const dir of j.time ? [j.time] : [1, -1]) for (const [a, b] of rounds(j, setup)) for (let own = a + every / 2; own < b; own += every) for (const across of [-0.06, 0, 0.06]) {
    const m = 2 * Math.round(own * K / T / 2);
    out.push({ dir, at: [j.x - across * Math.sin(j.angle), j.y + across * Math.cos(j.angle)], m: dir > 0 ? m : K - m });
  }
  return out;
}
/** How far the blobs of a draft are from those of the film that takes its place. In a loop a draft lets a blob go half a step sooner or later
 *  than the film: such faint ones are left out. */
function under(draft, film) {
  const all = slices(draft), most = Math.max(...all.map((m) => Math.max(...[...sliceOf(draft, m).blobs].filter((_, i) => i % 4 === 2).map(Math.abs))));
  return parted(draft, film, all.map((m) => [m, 2 * m]), [1, -1], 0.005 * most);
}
const drafts = () => each((s) => {
  const film = solve(s.jets, filmChoice(s)), draft = solve(s.jets, filmChoice(s, true)), { K, loop } = draft.setup, FOR = 2 * K / T; // ink is followed for 2 s
  const ink = mouths(s.jets, draft.setup).map(({ dir, at, m }) => {
    const n = loop ? m + dir * FOR : Math.min(K, Math.max(0, m + dir * FOR)), p = carry(draft, at, m, n), q = carry(film, at, 2 * m, 2 * n);
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const blobs = under(draft, film);
  return { blobs: { mean: places(blobs.mean, 4), most: places(blobs.most, 4) }, ink: { median: places(median(ink), 4), most: places(Math.max(...ink), 4) } };
});

// ---- hasty: what the page shows first is a draft that was sought for only a moment. How often had it to be blurred where the whole film is not,
// and how often is it another film, more than a tenth of a jet's width from the one that takes its place?
const hasty = () => {
  const all = READY.flatMap((id) => FLUIDS.map(([medium, wrap]) => fresh(id, { medium, wrap }))).filter((s) => !why(s, 'wrap', s.wrap)).map((s) => {
    const make = filmmaker(), draft = make(s.jets, { ...filmChoice(s, true), quick: true }), film = make(s.jets, filmChoice(s));
    return { blurred: draft.blur > film.blur, another: under(draft, film).mean > LIP / 5 };
  });
  return { of: all.length, blurred: all.filter((f) => f.blurred).length, another: all.filter((f) => f.another).length };
};

// ---- fluids: how far the two kinds turn each other's ink aside in each fluid: how far it is, on the mean over the first five seconds of its
// way, from where it would be without the other kind, in widths of a jet
const aside = (s) => {
  const choice = filmChoice(s, true), film = solve(s.jets, choice), { K, loop } = film.setup, gaps = [];
  const alone = Object.fromEntries([1, -1].map((dir) => [dir, solve(s.jets.filter((j) => j.time !== -dir).map((j) => ({ ...j, time: dir })), choice)]));
  for (const { dir, at, m } of mouths(s.jets, film.setup)) {
    for (let p = at, q = at, k = m, left = Math.round(2.5 * K / T); left && (loop || (k + 2 * dir >= 0 && k + 2 * dir <= K)); left--, k += 2 * dir) {
      p = carry(film, p, k, k + 2 * dir); q = carry(alone[dir], q, k, k + 2 * dir); gaps.push(Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  }
  return places(mean(gaps) / (2 * LIP), 2);
};
const fluids = () => each((s) => Object.fromEntries(Object.keys(MEDIA).map((medium) => [medium, aside({ ...s, medium })])));

// ---- nudge: how fast a small difference grows. One side alone, so that nothing is solved for: it is only marched.
const NUDGE = 1e-5; // well above the last digit of the film's table
/** The engine reads a jet's place once for every blob it sheds, so a jet that answers one question a little differently has one
 *  blob moved, and a jet that answers each a little differently has every blob moved. */
const movedOne = (jet) => { let n = 0; return Object.defineProperty({ ...jet }, 'x', { get: () => jet.x + (n++ ? 0 : NUDGE) }); };
const movedAll = (jet, rnd) => {
  const off = (key) => ({ get: () => jet[key] + NUDGE * (2 * rnd() - 1) });
  return Object.defineProperties({ ...jet }, { x: off('x'), y: off('y') });
};
function growth(medium, all) {
  const seconds = [1, 2, 3, 4, 5, 6], rows = [];
  for (let k = 0; k < 20; k++) {
    const jets = arrangement(k, 1), rnd = random(k), choice = { medium };
    jets[0].phase = 0; // the nudge comes at the start
    const a = solve(jets, choice), b = solve(jets.map((j, i) => (all ? movedAll(j, rnd) : i ? j : movedOne(j))), choice);
    rows.push(seconds.map((s) => {
      const p = sliceOf(a, s * a.setup.K / T).blobs, q = sliceOf(b, s * a.setup.K / T).blobs;
      let most = 0;
      for (let i = 0; i < p.length; i += 4) most = Math.max(most, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1]));
      return most / NUDGE;
    }));
  }
  const over = (f) => seconds.map((_, i) => f(rows.map((r) => r[i])));
  return { median: over(median), least: over((v) => Math.min(...v)), most: over((v) => Math.max(...v)) };
}
const grown = (medium, all) => { const g = growth(medium, all); return { median: digits(g.median), least: digits(g.least), most: digits(g.most) }; };

// ---- bits: what 6 s cost
function bits() {
  const { water } = MEDIA, { median: m, least, most } = growth('ideal', true), lost = (rate) => places(rate * T / Math.LN2, 1), at = (v) => places(Math.log2(v[5]), 1);
  const spread = (w) => water.nu * (2 * Math.PI / w) ** 2;
  return [
    { cause: 'Honey', of: 'the flow follows the push at once: 0 beyond rounding', bits: 0 },
    { cause: 'Ideal: a small error grows', of: `log₂ of the growth: log₂(${digits(m[5])})`, bits: at(m), from: at(least), to: at(most) },
    { cause: 'Water: friction', of: `λT/ln 2, λ = ${water.drag}`, bits: lost(water.drag) },
    { cause: 'Water: spreading, detail as wide as a jet', of: `ν(2π/w)²T/ln 2, ν = ${water.nu}, w = 0.2`, bits: lost(spread(0.2)) },
    { cause: 'Water: spreading, detail half a jet wide', of: `ν(2π/w)²T/ln 2, ν = ${water.nu}, w = 0.1`, bits: lost(spread(0.1)) },
  ];
}

// ---- stir: one hand in the Pair at the half. Whose picture changes, before it or after it? Each kind turns the other aside, so both change on both sides
const PATIENT = { tol: 1e-6 }, HAND = 0.3; // the hand is in the fluid for .3 s on either side of its moment
/** The film of jets with a hand in it. The engine follows it up from the film without; null where no one flow was found on that way. */
export function stirUp(jets, choice, hand) {
  const film = solve(jets, { ...choice, stirs: [hand] });
  return film.settled && !film.blur ? film : null;
}
/** How far a hand has moved the blobs of each kind before it and after it: [forward, backward], each { before, after } of { most, mean }. */
export function sides(calm, film, at) {
  const { K } = calm.setup, when = (on) => slices(calm).filter((m) => on(m * T / K)).map((m) => [m]), before = when((t) => t < at - HAND), after = when((t) => t > at + HAND);
  return [1, -1].map((dir) => ({ before: parted(calm, film, before, [dir]), after: parted(calm, film, after, [dir]) }));
}
function stir() {
  const at = T / 2, s = fresh('pair'), choice = filmChoice(s), calm = solve(s.jets, choice), { K } = calm.setup, seconds = Array.from({ length: 25 }, (_, i) => i / 4);
  const own = (w, r) => (w ? r[1].before.mean / r[1].after.mean : r[0].after.mean / r[0].before.mean); // the side it should change over the other one
  const film = stirUp(s.jets, choice, { x: 0, y: 0, at, turn: 2 }), one = sides(calm, film, at), say = (v) => ({ mean: places(v.mean), most: places(v.most) });
  const out = { at, place: [0, 0], turn: 2, seconds };
  ['forward', 'backward'].forEach((name, w) => {
    out[name] = { before: say(one[w].before), after: say(one[w].after), times: digits(own(w, one)), curve: places(seconds.map((t) => parted(calm, film, [[Math.round(t * K / T)]], [w ? -1 : 1]).mean)) };
  });
  // a tenth of that hand, here and there and at other moments: how far does the ratio hang on that? (A hard one cannot be followed everywhere)
  const hands = [-0.3, 0, 0.3].flatMap((x) => [-0.4, -0.1, 0.2].flatMap((y) => [2, 3, 4].map((t) => ({ x, y, at: t, turn: 0.2 }))));
  const all = hands.map((h) => [stirUp(s.jets, choice, h), h]).filter(([f]) => f).map(([f, h]) => sides(calm, f, h.at));
  const spread = (w) => { const v = sorted(all.map((r) => own(w, r))); return { least: digits(v[0]), median: digits(median(v)), most: digits(v.at(-1)), over1: v.filter((x) => x > 1).length }; };
  out.elsewhere = { turn: 0.2, hands: hands.length, followed: all.length, forward: spread(0), backward: spread(1) };
  // the hand's first touch: how far is the film with a thousandth of a hand from the calm one, looked for from nothing as the page does, and followed?
  out.touch = each((r) => {
    const c = filmChoice(r, true), rest = solve(r.jets, c), stirs = [{ x: 0, y: 0, at, turn: 0.001 }], far = (f) => between(rest, f);
    return { page: far(solve(r.jets, { ...c, stirs })), followed: far(solve(r.jets, { ...c, stirs, near: rest.end })) };
  });
  return out;
}

// ---- still: a jet that runs both ways alone is its own film backwards, so at the half its fluid stands still, and its ink with it.
// The Mirror's jets are the same in a mirror with the film played backwards. Is its film?
function still() {
  const speeds = (film, places_ = HUNDRED, part = Math.hypot) => slices(film, 2).map((m) => mean(places_.map(([x, y]) => Math.abs(part(...flowAt(film, m, x, y)[0])))));
  const say = (film, v = speeds(film)) => ({ half: digits(v[v.length >> 1]), mean: digits(mean(v)), curve: places(v.filter((_, i) => i % 4 === 0), 4) });
  const alone = solve([{ x: -0.6, y: 0, angle: 0, time: 0, phase: 0.1 }], { medium: 'water', T, ...PATIENT });
  const { shown, other } = mirrors(), axis = Array.from({ length: 17 }, (_, i) => [0, -0.8 + i / 10]); // up the middle, where in a true mirror nothing moves up or down at the half
  const up = (film) => { const v = speeds(film, axis, (_, w) => w), m = (v.length >> 1); return { half: digits(v[m]), mean: digits(mean(v)) }; };
  const full = (film) => ({ settled: film.settled, blur: film.blur, uneven: digits(uneven(film)), ...say(film), up: up(film) });
  // the other film's image is a film too, so the Mirror has three
  return { alone: say(alone), mirror: full(shown), other: full(other), between: between(shown, other) };
}
/** How far the Mirror's film is from itself in a mirror, played backwards: the mean over its blobs, by strength. */
function uneven(film) {
  const { K } = film.setup;
  let sum = 0, weight = 0;
  for (const m of slices(film, 2)) {
    const p = sliceOf(film, m), q = sliceOf(film, K - m), ahead = p.blobs.subarray(0, 4 * p.forward), behind = q.blobs.subarray(4 * q.forward), half = ahead.length / 2;
    if (ahead.length !== behind.length) continue; // the green jet's and the other's blobs come at one moment, so there are as many of each
    for (let i = 0; i < ahead.length; i += 4) { // left lip for right lip; the forward side lists the orange jet first, the backward one the green
      const j = (((i / 4) ^ 1) * 4 + half) % ahead.length, w = Math.abs(ahead[i + 2]);
      sum += w * Math.hypot(ahead[i] + behind[j], ahead[i + 1] - behind[j + 1]); weight += w;
    }
  }
  return sum / weight;
}
/** The film the engine finds when one side goes first. Where the jets look the same with time turned round it treats both sides alike, so one jet is made a
 *  little stronger for a start; from there on the jets are as they were. */
const onesided = (s, choice) => {
  const first = solve(s.jets.map((j, i) => ({ ...j, speed: (j.speed ?? 1) + (i ? 0 : 0.002) })), choice);
  return solve(s.jets, { ...choice, near: first.end });
};
/** The Mirror's film as the page has it, only more exact, and the other one. */
function mirrors() {
  const s = fresh('mirror'), choice = { ...filmChoice(s), ...PATIENT };
  return { shown: solve(s.jets, choice), other: solve(s.jets, { ...choice, draft: onesided(s, filmChoice(s, true)) }) };
}

// ---- several: the same jets, more than one film. Both ends are given, and that need not settle what happens between
/** How far two films of the same jets are apart: the farthest any blob is from itself in the other, and the mean by strength. */
function between(a, b) { const v = parted(a, b, slices(a).map((m) => [m])); return { most: places(v.most), mean: places(v.mean) }; }
/** Every ready arrangement looked for in five ways. `films`: how many came out that differ by more than a tenth of a jet's width, as a draft;
 *  `which`: for each way the film it led to; `between`: how far the second one is from the first. */
const several = (s) => {
  const c = { ...filmChoice(s, true), tol: 1e-4 }, { push } = MEDIA.water, found = [], by = (list) => list.reduce((f, k) => solve(s.jets, { ...c, push: k * push, near: f?.end }), null);
  const ways = {
    page: solve(s.jets, c), 'one side first': onesided(s, c), 'from weaker jets': by([0.95, 0.96, 0.97, 0.98, 0.99, 1]), 'from stronger jets': by([1.05, 1.04, 1.03, 1.02, 1.01, 1]),
    'after a touch': solve(s.jets, { ...c, near: solve(s.jets, { ...c, stirs: [{ x: 0, y: 0, at: T / 2, turn: 0.001 }] }).end }),
  };
  const which = Object.fromEntries(Object.entries(ways).map(([way, f]) => {
    if (!f.settled || f.blur) return [way, null];
    const at = found.findIndex((g) => between(f, g).most <= 0.02);
    return [way, at < 0 ? found.push(f) : at + 1];
  }));
  return { films: found.length, which, ...(found[1] ? { between: between(found[1], found[0]) } : {}) };
};

// ---- flip: turn every jet's time round, play the film backwards, and it is the first film again
function flip() {
  let flow = 0, places_ = 0, fastest = 0, films = 0;
  for (const id of READY) for (const [medium, wrap] of FLUIDS) {
    const s = fresh(id, { medium, wrap });
    if (why(s, 'wrap', wrap)) continue;
    const a = solve(s.jets, filmChoice(s, true)), b = solve(s.jets.map((j) => ({ ...j, time: -j.time })), filmChoice(s, true)), { K } = a.setup;
    films++;
    for (let m = 0; m <= K; m += 4) {
      const p = sliceOf(a, m), q = sliceOf(b, K - m), ahead = 4 * p.forward, behind = 4 * q.forward;
      for (let i = 0; i < p.blobs.length; i += 4) {
        const j = i < ahead ? behind + i : i - ahead;
        places_ = Math.max(places_, Math.hypot(p.blobs[i] - q.blobs[j], p.blobs[i + 1] - q.blobs[j + 1]));
      }
      for (const [x, y] of HUNDRED.filter((_, i) => i % 10 === (m / 4) % 10)) {
        const u = flowAt(a, m, x, y), v = flowAt(b, K - m, x, y);
        for (const w of [0, 1]) {
          flow = Math.max(flow, Math.hypot(u[w][0] + v[1 - w][0], u[w][1] + v[1 - w][1]));
          fastest = Math.max(fastest, Math.hypot(...u[w]));
        }
      }
    }
  }
  return { films, flow: digits(flow, 1), blobs: digits(places_, 1), fastest: digits(fastest) };
}

// ---- symmetry: the Star turned by two places is itself a little later, and in a mirror itself played backwards; the Wheel, whose jets
// all blow at one moment, is itself played backwards when it is turned by one place
function symmetry() {
  const out = {}, turnBy = (a) => ([u, v]) => [Math.cos(a) * u - Math.sin(a) * v, Math.sin(a) * u + Math.cos(a) * v];
  for (const id of ['star', 'galaxy', 'wheel']) {
    const s = fresh(id), film = solve(s.jets, { ...filmChoice(s), ...PATIENT }), { K } = film.setup, n = s.jets.length, two = turnBy(4 * Math.PI / n), one = turnBy(2 * Math.PI / n);
    const glass = ([u, v]) => two([u, -v]); // the mirror stands between places 0 and 1 of the Star, 360/n degrees from the right
    const later = id === 'wheel' ? 0 : K / n, back = id === 'wheel' ? one : id === 'star' ? glass : null;
    let turn = 0, reverse = 0, fastest = 0;
    HUNDRED.forEach((p, i) => {
      const m = (i * 7) % K, here = flowAt(film, m, ...p)[0], w = two(here), u = flowAt(film, (m + later) % K, ...two(p))[0];
      turn = Math.max(turn, Math.hypot(w[0] - u[0], w[1] - u[1])); fastest = Math.max(fastest, Math.hypot(...here));
      if (back) { const v = back(here), r = flowAt(film, K - m, ...back(p))[0]; reverse = Math.max(reverse, Math.hypot(v[0] + r[0], v[1] + r[1])); }
    });
    out[id] = { turn: digits(turn, 1), ...(back ? { reverse: digits(reverse, 1) } : {}), fastest: digits(fastest), slices: later };
  }
  return out;
}

// ---- compare: is it water? The same start on a grid, solved by waves (spectral.mjs), and both 3 s later
const GRID = { n: 256, box: 2.4 }, STEP = 0.02, FROM = 1.25, FOR = 3;
const puff = (x, y, degrees) => ({ x, y, angle: degrees * Math.PI / 180, time: 1, rounds: 1, phase: 0, blow: 0.9 });
function compare(jets) {
  const film = solve(jets, { medium: 'water' }), { K, nu, drag } = film.setup, solver = spectral({ ...GRID, nu, drag }), { n } = GRID;
  // the vorticity of a slice, a part for each lip of each jet: the blobs stand in the order of the jets
  const parts = (t) => jets.flatMap((_, j) => [1, -1].map((sign) => {
    const { blobs } = sliceOf(film, Math.round(t * K / T)), each = blobs.length / jets.length, f = new Float64Array(n * n);
    for (let i = j * each; i < (j + 1) * each; i += 4) {
      const [x, y, turn, w] = blobs.subarray(i, i + 4);
      if (turn * sign <= 0) continue;
      const across = solver.places.map((p) => Math.exp(-w * (p - x) ** 2)), up = solver.places.map((p) => (turn * w / Math.PI) * Math.exp(-w * (p - y) ** 2));
      for (let a = 0; a < n; a++) if (Math.abs(up[a]) > 1e-15) for (let b = 0; b < n; b++) f[a * n + b] += up[a] * across[b];
    }
    return f;
  }));
  const start = parts(FROM), blobs = parts(FROM + FOR), { parts: grid } = solver.run(start, FOR, STEP);
  // the middle of a puff is half way between its two halves
  const middle = (all, j) => { const [a, b] = [solver.centre(all[2 * j]), solver.centre(all[2 * j + 1])]; return [(a.x + b.x) / 2, (a.y + b.y) / 2]; };
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), over = (f) => digits(mean(puffs.map(f)));
  const puffs = jets.map((_, j) => ({ from: middle(start, j), blobs: middle(blobs, j), grid: middle(grid, j) }));
  return {
    flow: digits(solver.speed(grid.map((f, p) => f.map((v, i) => v - blobs[p][i]))) / solver.speed(grid)),
    apart: over((p) => gap(p.blobs, p.grid)), went: { blobs: over((p) => gap(p.from, p.blobs)), grid: over((p) => gap(p.from, p.grid)) },
  };
}
const about = () => {
  const { nu, drag } = MEDIA.water;
  return { seconds: FOR, points: GRID.n, box: GRID.box, solverError: digits(checkOnVortex({ n: 128, nu, drag, dt: STEP }), 1) };
};

// ---- speed: how long a film takes. Whatever else the machine does only adds to a time, so the best of all tries counts
function speed() {
  const quickest = (s, draft) => Math.round(Math.min(...Array.from({ length: 7 }, () => timed(() => solve(s.jets, filmChoice(s, draft)))[1])));
  return each((s) => ({ film: quickest(s, false), draft: quickest(s, true) }));
}

/** The parts; a name is the place of its answer in numbers.json. */
export const PARTS = {
  'settle.sweeps': sweeps, 'settle.others': others, 'settle.star': () => curve('star'), 'settle.pair': () => curve('pair'), 'settle.mill': () => curve('mill'),
  'odds.of': () => OF, 'odds.water.take': () => odds('water', false), 'odds.water.loop': () => odds('water', true), 'odds.ideal.take': () => odds('ideal', false), 'odds.plain.water.take': () => plainly('water', false), 'odds.plain.water.loop': () => plainly('water', true), 'odds.plain.ideal.take': () => plainly('ideal', false),
  moved, area, draft: drafts, hasty, fluids,
  'nudge.about': () => ({ by: NUDGE, of: 20, seconds: [1, 2, 3, 4, 5, 6] }), 'nudge.water': () => grown('water'), 'nudge.ideal': () => grown('ideal'),
  'nudge.every.water': () => grown('water', true), 'nudge.every.ideal': () => grown('ideal', true),
  bits, stir, still, ...Object.fromEntries(READY.map((id) => [`several.${id}`, () => several(fresh(id))])), flip, symmetry,
  'compare.about': about, 'compare.one': () => compare([puff(-0.6, 0, 0)]), 'compare.two': () => compare([puff(-0.6, 0, 0), puff(0, -0.6, 90)]),
  speed,
};

// ---- the run
/** What the numbers hang on, as it stands: a hash of the engine and of the ready arrangements. */
export function engine() {
  const hash = createHash('sha256').update(readFileSync(new URL('../engine/vortex.js', import.meta.url)));
  for (const id of READY) hash.update(filmKey(fresh(id)));
  return hash.digest('hex').slice(0, 12);
}
function one(name) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', name], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.on('close', (code) => (code ? fail(new Error(`${name} ended with ${code}`)) : done(JSON.parse(text))));
  });
}
async function main(wanted) {
  const all = Object.keys(PARTS), under = (w) => (p) => p === w || p.startsWith(`${w}.`), unknown = wanted.filter((w) => !all.some(under(w)));
  if (unknown.length) throw new Error(`no such part: ${unknown.join(', ')}. The parts: ${[...new Set(all.map((p) => p.split('.')[0]))].join(', ')}`);
  const names = all.filter((p) => !wanted.length || wanted.some((w) => under(w)(p)));
  const t0 = performance.now(), before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}, now = engine(), got = new Map();
  let spent = 0;
  for (const name of names) {
    const { answer, ms } = await one(name);
    spent += ms;
    got.set(name, answer);
    console.log(`${(ms / 1000).toFixed(1).padStart(6)} s  ${name}`); // of processor time
  }
  if (engine() !== now) throw new Error('the engine was changed while it was measured, so nothing is written: run it again');
  const next = {}; // written anew, always in the same order
  for (const name of all) {
    const path = name.split('.'), last = path.pop(), v = got.has(name) ? got.get(name) : [...path, last].reduce((at, k) => at?.[k], before);
    if (v !== undefined) path.reduce((at, k) => (at[k] ??= {}), next)[last] = v;
  }
  // a number is only as good as the engine it came from: the build says when they no longer belong together. Measured part by part on a new
  // engine, they keep the old mark until the last part has been done
  const { made: was = {} } = before, done = new Set([...names, ...(was.next?.engine === now ? was.next.parts : was.engine === now ? all.filter((p) => p.split('.').reduce((at, k) => at?.[k], before) !== undefined) : [])]), left = all.filter((p) => !done.has(p));
  const made = left.length ? { engine: was.engine, date: was.date, next: { engine: now, parts: all.filter((p) => done.has(p)) } } : { engine: now, date: new Date().toLocaleDateString('sv') };
  if (left.length) console.log(`Still from another engine: ${left.join(', ')}`);
  writeFileSync(OUT, `${JSON.stringify({ made, ...next }, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, a) => `[${a.replace(/\s+/g, ' ')}]`)}\n`);
  console.log(`${names.length} parts in ${((performance.now() - t0) / 1000).toFixed(0)} s, ${(spent / 1000).toFixed(0)} s of processor time: ${OUT}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--one') { const [answer, ms] = timed(PARTS[process.argv[3]]); process.stdout.write(JSON.stringify({ answer, ms })); }
  else await main(process.argv.slice(2));
}
