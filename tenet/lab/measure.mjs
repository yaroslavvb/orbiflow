#!/usr/bin/env node
// measure.mjs — the numbers the tutorial quotes, measured on the engine as it stands.
//
//   node tenet/lab/measure.mjs            all of them, about four minutes of one processor, four parts at a time
//   node tenet/lab/measure.mjs home odds  only the parts whose names begin so; the rest of numbers.json stays
//
// Every part runs in a process of its own and its name is its place in numbers.json. Lengths are in units of the plane (half
// the stage), times in seconds, `ms` is processor time. The same seeds give the same arrangements every time.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MEDIA, flowAt, outAndBack, sendBack, sliceOf, solve } from '../engine/vortex.js';
import { FEEL, PRESETS, T, filmChoice, fresh, why } from '../stage/model.js';
import { INK, lattice, plan } from '../gas/rule.js';
import { census, makeTwin } from '../gas/gas.js';
import { FILMS } from '../tutorial/films.js';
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

// ---- settle: how much the film still changes, sweep by sweep
const curve = (id, medium, wrap) => {
  const s = fresh(id, { medium, wrap }), run = (memory) => digits(solve(s.jets, { ...filmChoice(s), sweeps: 24, tol: 1e-12, ...memory }).record);
  return { plain: run({ memory: 0 }), mixed: run({}) };
};

// ---- odds: how often a random arrangement settles: as it stands, by plain repetition, and without the smoothing
const OF = 40;
const odds = (medium, loop, extra = {}) => {
  const runs = Array.from({ length: OF }, (_, k) => timed(() => solve(arrangement(k), { medium, loop, ...extra })));
  return { settled: runs.filter(([f]) => f.settled).length, sweeps: median(runs.map(([f]) => f.record.length)), ms: Math.round(median(runs.map(([, ms]) => ms))) };
};

// ---- nudge: how fast a small difference grows. One side alone, so that nothing is solved for: it is only marched.
const NUDGE = 1e-6;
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
    const jets = arrangement(k, 1), rnd = random(k), choice = { medium, feel: [0, 0] };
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
    { cause: 'Gas', of: 'every step only shuffles the bits: 0', bits: 0 },
    { cause: 'Honey', of: 'the flow follows the push at once: 0 beyond rounding', bits: 0 },
    { cause: 'Ideal: a small error grows', of: `log₂ of the growth: log₂(${digits(m[5])})`, bits: at(m), from: at(least), to: at(most) },
    { cause: 'Water: friction', of: `λT/ln 2, λ = ${water.drag}`, bits: lost(water.drag) },
    { cause: 'Water: spreading, detail as wide as a jet', of: `ν(2π/w)²T/ln 2, ν = ${water.nu}, w = 0.2`, bits: lost(spread(0.2)) },
    { cause: 'Water: spreading, detail half a jet wide', of: `ν(2π/w)²T/ln 2, ν = ${water.nu}, w = 0.1`, bits: lost(spread(0.1)) },
  ];
}

// ---- home: who comes back when every motion is turned round at the half?
const around = FILMS.home.state().jets; // the very jets of the tutorial's picture beside the chart
const MOUTH = 0.086, SPECKS = 200; // half the width of the ink at a mouth, as painted
/** The mean distance of the specks at each of `seconds` on the way back from where each was as long before the half. A speck
 *  is followed through the whole film, from behind the mouth it leaves by. `stride` slices make one step. */
function miss(medium, seconds, stride) {
  const film = sendBack(around, { medium, slices: 384 }), { K } = film.setup, { blow } = outAndBack(around[0], T);
  const h = stride * T / K, n = K / stride, sum = seconds.map(() => 0);
  const step = ([x, y], m, way) => { // the classic fourth order
    const f = (dx, dy, on) => flowAt(film, m + way * on * stride, x + way * h * dx, y + way * h * dy)[0];
    const a = f(0, 0, 0), b = f(a[0] / 2, a[1] / 2, 0.5), c = f(b[0] / 2, b[1] / 2, 0.5), d = f(c[0], c[1], 1);
    return [x + way * h * (a[0] + 2 * b[0] + 2 * c[0] + d[0]) / 6, y + way * h * (a[1] + 2 * b[1] + 2 * c[1] + d[1]) / 6];
  };
  for (let i = 0; i < SPECKS; i++) {
    const j = around[i % 3], across = 0.84 * MOUTH * (2 * ((i * 0.6180339887) % 1) - 1), leaves = Math.round(blow * (i + 0.5) / SPECKS / h), path = [];
    path[leaves] = [j.x - across * Math.sin(j.angle), j.y + across * Math.cos(j.angle)];
    for (let q = leaves; q < n; q++) path[q + 1] = step(path[q], q * stride, 1);
    for (let q = leaves; q > 0; q--) path[q - 1] = step(path[q], q * stride, -1);
    seconds.forEach((t, k) => { const q = Math.round(t / T * n), a = path[q], b = path[n - q]; sum[k] += Math.hypot(a[0] - b[0], a[1] - b[1]) / SPECKS; });
  }
  return sum;
}
function home() {
  const seconds = Array.from({ length: 13 }, (_, i) => 3 + i / 4), out = { seconds }, halving = {};
  for (const medium of ['honey', 'water', 'ideal']) {
    const coarse = miss(medium, seconds, 4), fine = miss(medium, seconds, 2);
    out[medium] = places(fine, 4); halving[medium] = digits(Math.max(...fine.map((v, i) => Math.abs(v - coarse[i]))), 1);
  }
  return { ...out, gas: seconds.map(() => 0), halving }; // the gas is exact by its rule: test/gas.test.js
}

// ---- poke: the Relay's backward gas runs to its own start by being undone, step by step. Left alone it comes home. And
// with one particle taken out at the half?
function poke() {
  const lat = lattice([1.12, 0.67], 48), half = lat.steps / 2, nodes = lat.W * lat.H, places_ = 6;
  const gas = makeTwin(lat, plan(fresh('relay').jets, lat, { T, dir: -1 }), T), first = gas.gas.slice();
  const inked = () => census(gas.gas).labels.slice(INK).reduce((a, b) => a + b, 0);
  const home = (k) => { // k = 0: nothing is taken; else the first moving particle found from the k-th place on
    gas.gas.set(first);
    for (let i = 0; i < half; i++) gas.step();
    const out = inked(), w = gas.gas;
    if (k) {
      let i = 2 * Math.floor(nodes * ((k * 0.6180339887) % 1)), at = 0;
      while (!(w[i] & 0xffffff)) i = (i + 2) % w.length;
      while (!(w[i] >>> at & 15)) at += 4;
      w[i] &= ~(15 << at);
    }
    for (let i = 0; i < half; i++) gas.unstep();
    let wrong = 0;
    for (let i = 0; i < first.length; i += 2) if (gas.gas[i] !== first[i] || gas.gas[i + 1] !== first[i + 1]) wrong++;
    return { wrong: wrong / nodes, out: inked() / out };
  };
  const runs = Array.from({ length: places_ }, (_, k) => home(k + 1)), range = (key) => digits([Math.min(...runs.map((r) => r[key])), Math.max(...runs.map((r) => r[key]))], 4);
  // `wrong`: the part of the nodes that are not as they were; `out`: the ink still out, as a part of what was out at the half
  return { at: T / 2, nodes, steps: lat.steps, alone: home(0), taken: { places: places_, wrong: range('wrong'), out: range('out') } };
}

// ---- stir: one hand at 3 s. Whose picture changes, before it or after it?
function stir() {
  const at = 3, seconds = Array.from({ length: 25 }, (_, i) => i / 4), out = { at, seconds };
  const [f, b] = PRESETS.relay.jets(), jets = [{ ...f, y: 0.45 }, { ...b, y: -0.45 }];
  for (const feel of ['none', 'some', 'both']) {
    const choice = { medium: 'water', feel: FEEL[feel], tol: 1e-9, sweeps: 60 }, calm = solve(jets, choice), { K } = calm.setup;
    const stirred = solve(jets, { ...choice, stirs: [{ x: 0, y: 0, at, turn: 2 }] });
    const moved = Array.from({ length: K + 1 }, (_, m) => { // the farthest any blob of each kind has been moved
      const p = sliceOf(calm, m), q = sliceOf(stirred, m), far = [0, 0];
      for (let i = 0; i < p.blobs.length; i += 4) {
        const w = i < 4 * p.forward ? 0 : 1;
        far[w] = Math.max(far[w], Math.hypot(p.blobs[i] - q.blobs[i], p.blobs[i + 1] - q.blobs[i + 1]));
      }
      return far;
    });
    // the hand is in the fluid for .3 s on either side of its moment
    const most = (w, from, to) => places(Math.max(...moved.filter((_, m) => m * T / K >= from && m * T / K <= to).map((r) => r[w])));
    out[feel] = Object.fromEntries(['forward', 'backward'].map((name, w) => {
      const curve = places(seconds.map((s) => moved[Math.round(s * K / T)][w]));
      return [name, { before: most(w, 0, at - 0.3), after: most(w, at + 0.3, T), curve }];
    }));
  }
  return out;
}

// ---- freeze: a jet that runs both ways is its own film backwards, so at the half the flow of the two together stands still
function freeze() {
  const speeds = (soft) => {
    const film = solve([{ x: -0.6, y: 0, angle: 0, time: 0, phase: 0.1 }], { medium: 'water', tol: 1e-9, sweeps: 80, ...soft });
    const { K } = film.setup, apart = { ...film, feel: [0, 0] };
    const all = Array.from({ length: K + 1 }, (_, m) => {
      const whole = HUNDRED.map(([x, y]) => { const [p, q] = flowAt(apart, m, x, y); return Math.hypot(p[0] + q[0], p[1] + q[1]); });
      const ink = HUNDRED.map(([x, y]) => Math.hypot(...flowAt(film, m, x, y)[0]));
      return [mean(whole), mean(ink)];
    });
    // `whole`: forward's own flow plus backward's own; `ink`: what carries the forward ink, which feels the other one smoothed
    const say = (w) => ({ half: digits(all[K / 2][w]), mean: digits(mean(all.map((r) => r[w]))) });
    return { settled: film.settled, whole: say(0), ink: say(1) };
  };
  return { smooth: speeds({}), sharp: speeds({ soft: 0 }) };
}

// ---- flip: turn every jet's time round, play the film backwards, and it is the first film again
function flip() {
  let flow = 0, places_ = 0, fastest = 0, films = 0;
  for (const id of Object.keys(PRESETS)) for (const medium of ['honey', 'water', 'ideal']) for (const wrap of ['take', 'loop']) {
    const s = fresh(id, { medium, wrap });
    if (why(s, 'wrap', wrap)) continue;
    const a = solve(s.jets, filmChoice(s)), b = solve(s.jets.map((j) => ({ ...j, time: -j.time })), filmChoice(s)), { K } = a.setup;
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

// ---- symmetry: the Star and the Wheel, turned by two places and a little later; and in a mirror, played backwards
function symmetry() {
  const out = {};
  for (const id of ['star', 'wheel']) {
    const s = fresh(id), film = solve(s.jets, filmChoice(s)), { K } = film.setup;
    const n = s.jets.length, later = K / n, c = Math.cos(4 * Math.PI / n), q = Math.sin(4 * Math.PI / n);
    let turn = 0, mirror = 0, fastest = 0; // the mirror stands between places 0 and 1, at 360/n degrees, so it takes an angle a to 720/n − a
    HUNDRED.forEach(([x, y], i) => {
      const m = (i * 7) % K, here = flowAt(film, m, x, y);
      const there = flowAt(film, (m + later) % K, c * x - q * y, q * x + c * y), glass = flowAt(film, K - m, c * x + q * y, q * x - c * y);
      for (const k of [0, 1]) {
        const [u, v] = here[k], [a, b] = there[k], [d, e] = glass[1 - k];
        turn = Math.max(turn, Math.hypot(c * u - q * v - a, q * u + c * v - b));
        mirror = Math.max(mirror, Math.hypot(c * u + q * v + d, q * u - c * v + e));
        fastest = Math.max(fastest, Math.hypot(u, v));
      }
    });
    out[id] = { turn: digits(turn, 1), mirror: digits(mirror, 1), fastest: digits(fastest), slices: later };
  }
  return out;
}

// ---- compare: is it water? The same start on a grid, solved by waves (spectral.mjs), and both 3 s later
const GRID = { n: 256, box: 2.4 }, STEP = 0.02, FROM = 1.25, FOR = 3;
const puff = (x, y, degrees) => ({ x, y, angle: degrees * Math.PI / 180, time: 1, rounds: 1, phase: 0, blow: 0.9 });
function compare(jets) {
  const film = solve(jets, { medium: 'water', feel: [0, 0] }), { K, nu, drag } = film.setup, solver = spectral({ ...GRID, nu, drag }), { n } = GRID;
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
  return Object.fromEntries(Object.keys(PRESETS).map((id) => { const s = fresh(id, { medium: 'water' }); return [id, { film: quickest(s, false), draft: quickest(s, true) }]; }));
}
/** And of the last run too, when that was on the same engine. */
const best = (now, last) => Object.fromEntries(Object.entries(now).map(([id, t]) => {
  const was = last?.[id] ?? t;
  return [id, { film: Math.min(t.film, was.film), draft: Math.min(t.draft, was.draft) }];
}));

const HOW = { mixed: {}, plain: { memory: 0 }, sharp: { soft: 0 } };
const oddsOf = (medium, wrap) => Object.fromEntries(Object.entries(HOW).map(([how, extra]) => [`odds.${medium}.${wrap}.${how}`, () => odds(medium, wrap === 'loop', extra)]));

/** The parts; a name is the place of its answer in numbers.json. */
export const PARTS = {
  'settle.water': () => curve('star', 'water', 'loop'), 'settle.ideal': () => curve('star', 'ideal', 'take'),
  'settle.mirror': () => curve('mirror', 'ideal', 'take'),
  'odds.of': () => OF, ...oddsOf('water', 'take'), ...oddsOf('water', 'loop'), ...oddsOf('ideal', 'take'),
  'nudge.about': () => ({ by: NUDGE, of: 20, seconds: [1, 2, 3, 4, 5, 6] }), 'nudge.water': () => grown('water'), 'nudge.ideal': () => grown('ideal'),
  'nudge.every.water': () => grown('water', true), 'nudge.every.ideal': () => grown('ideal', true),
  home, poke, bits, stir, freeze, flip, symmetry,
  'compare.about': about, 'compare.one': () => compare([puff(-0.6, 0, 0)]), 'compare.two': () => compare([puff(-0.6, 0, 0), puff(0, -0.6, 90)]),
  speed,
};
const LONG = /^(odds|compare|flip)\b/; // begun first; speed runs last and alone

// ---- the run
/** What the numbers hang on, as it stands: a hash of the engine, of the gas, of the ready arrangements and of the jets sent home. */
export function engine() {
  const hash = createHash('sha256').update(JSON.stringify(around.map(({ id, ...jet }) => jet)));
  for (const file of ['../engine/vortex.js', '../stage/model.js', '../gas/rule.js', '../gas/gas.js']) hash.update(readFileSync(new URL(file, import.meta.url)));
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
  const names = all.filter((p) => !wanted.length || wanted.some((w) => under(w)(p))), queue = names.filter((p) => p !== 'speed').sort((a, b) => LONG.test(b) - LONG.test(a));
  const t0 = performance.now(), before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}, now = engine(), got = new Map();
  const hand = async () => {
    while (queue.length) {
      const name = queue.shift(), t = performance.now();
      got.set(name, await one(name));
      console.log(`${((performance.now() - t) / 1000).toFixed(1).padStart(6)} s  ${name}`);
    }
  };
  await Promise.all([hand(), hand(), hand(), hand()]);
  if (names.includes('speed')) got.set('speed', best(await one('speed'), before.made?.engine === now ? before.speed : null));
  if (engine() !== now) throw new Error('the engine was changed while it was measured, so nothing is written: run it again');
  const next = {}; // written anew, always in the same order
  for (const name of all) {
    const path = name.split('.'), last = path.pop(), v = got.has(name) ? got.get(name) : [...path, last].reduce((at, k) => at?.[k], before);
    if (v !== undefined) path.reduce((at, k) => (at[k] ??= {}), next)[last] = v;
  }
  // a number is only as good as the engine it came from: the build says when they no longer belong together
  const sound = !wanted.length || !before.made || before.made.engine === now, made = sound ? { engine: now, date: new Date().toISOString().slice(0, 10) } : before.made;
  if (!sound) console.log(`The other parts were measured on another engine (${before.made.engine}, now ${now}): run all of them.`);
  writeFileSync(OUT, `${JSON.stringify({ made, ...next }, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, a) => `[${a.replace(/\s+/g, ' ')}]`)}\n`);
  console.log(`${names.length} parts in ${((performance.now() - t0) / 1000).toFixed(0)} s: ${OUT}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--one') process.stdout.write(JSON.stringify(PARTS[process.argv[3]]()));
  else await main(process.argv.slice(2));
}
