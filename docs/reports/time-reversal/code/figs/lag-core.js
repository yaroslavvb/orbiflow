// lag-core.js — the film's clock, for the figure "lag" and for code/check.mjs. Pure: no DOM, importable from Node.
//
// The functions below are src/tc-turn.js's own (at 8c6b1a60), copied word for word: turnEvery, turnSlots, turnNeed,
// turnLag, turnTimes, turnBracket and turnSolveSteps, with the constants they read. compareWithApp() imports the real
// src/tc-turn.js (only when it is called, so the page's bundle never holds the app) and checks every one of them on a
// grid of inputs.
//
// The ring's bookkeeping lives in src/fluid-turn-gl.js, keep() (lines 629-649), inside the engine's WebGL closure, so it
// cannot be imported: createRing() replays it line for line (as a separate replay did first), and selfCheck()
// replays a whole solve from an empty ring and compares the ring with the numbers that replay gave.
//
// What the film's clock says (tc-turn.js:11-16): a copy that runs backwards shows, at the clock's time s, the film at
//   a₁ = s − lag,   lag = (2s − τ) mod T,
// the last time that has already been of the times τ − s + kT. The lag grows twice as fast as the clock and comes
// round to nothing at s = τ/2 and τ/2 + T/2, where the two sides of a wall that turns time round agree. For the first
// TURN_FADE of lag after it comes round (0.2 s of clock), the film of one period before (a₂ = a₁ − T) is shown too,
// by w₂ = 1 − x²(3 − 2x), x = lag / TURN_FADE.

/** How many pictures of the fluid are kept in a period (tc-turn.js:24). */
export const TURN_SHOTS = 36;
/** How much lag the film takes to change over where its time comes round, in seconds of the film (tc-turn.js:26). */
export const TURN_FADE = 0.4;
/** How far past the newest picture the film may be read (tc-turn.js:28). */
export const TURN_AHEAD = 0.06;
/** The solve (tc-turn.js:334). */
export const TURN_SOLVE = Object.freeze({ rate: 60, sweeps: 2, ramp: 0.6, standMs: 350 });
/** The period of the Jets while a timing is on, in seconds (src/tc-store.js:161, TC_PERIOD). */
export const PERIOD = 6;

/** The time between two kept pictures (seconds), and how many places the ring has (tc-turn.js:31-32). */
export const turnEvery = (period) => period / TURN_SHOTS;
export const turnSlots = (period) => TURN_SHOTS + Math.ceil(TURN_FADE / turnEvery(period)) + 3;
/** How much film must be kept before a copy can be shown backwards at every moment (seconds; tc-turn.js:34). */
export const turnNeed = (period) => period + TURN_FADE + turnEvery(period);

/** How long ago the film's time for the clock `s` was: (2 s − τ) mod T, in [0, T) (tc-turn.js:37-40). */
export function turnLag(clock, tau, period) {
  const x = (2 * clock - tau) % period;
  return x < 0 ? x + period : x;
}

/**
 * What a copy that runs backwards shows at the clock's time: the film at `at`, and by `w2` of it the film one period
 * before (`at2`), while the lag has just come round (tc-turn.js:46-49).
 */
export function turnTimes(clock, tau, period) {
  const lag = turnLag(clock, tau, period), at = clock - lag, x = lag / TURN_FADE;
  return { lag, at, at2: at - period, w2: x < 1 ? 1 - x * x * (3 - 2 * x) : 0 };
}

/**
 * Which two kept pictures stand round the time `at`: { a, b, mix, da, db }, places in the ring (a the earlier), how far
 * from a to b, and the ways from each in seconds. Null where the ring does not hold the time (tc-turn.js:58-71).
 */
export function turnBracket(times, newest, count, at, ahead = TURN_AHEAD) {
  if (count < 2 || newest < 0) return null;
  const n = times.length, oldest = (newest - count + 1 + 2 * n) % n;
  if (!(at >= times[oldest]) || !(at <= times[newest] + ahead)) return null;
  let a = (newest - 1 + n) % n;
  if (at <= times[newest]) {
    for (let i = count - 2; i >= 0; i--) {
      const k = (oldest + i) % n;
      if (times[k] <= at) { a = k; break; }
    }
  }
  const b = (a + 1) % n, span = times[b] - times[a];
  return { a, b, mix: span > 1e-9 ? (at - times[a]) / span : 1, da: at - times[a], db: times[b] - at };
}

/** How many steps of the fluid the solve takes, for a period in seconds (tc-turn.js:337-338). */
export const turnSolveSteps = (period, sweeps = TURN_SOLVE.sweeps) =>
  Math.ceil((turnNeed(period) + TURN_SOLVE.ramp + sweeps * period) * TURN_SOLVE.rate);

/**
 * The ring of kept pictures, as src/fluid-turn-gl.js keep() keeps it (lines 629-649), replayed: at the end of every
 * step the fluid as it is goes into the newest place; a place stays (is frozen) once a picture's time, T/36, has gone
 * by since the last that stayed, and the next step opens a new place; a hole longer than four pictures' times starts
 * the film again. Returns { slots, every, times, newest, count, keep(clock), covered() }.
 */
export function createRing(period) {
  const slots = turnSlots(period), every = turnEvery(period), times = new Float64Array(slots);
  let newest = -1, count = 0, frozen = true, lastFrozen = -1e9;
  const forget = () => { newest = -1; count = 0; frozen = true; lastFrozen = -1e9; };
  return {
    slots, every, times,
    get newest() { return newest; },
    get count() { return count; },
    keep(clock) {
      if (count > 0 && clock - times[newest] > 4 * every) forget();
      let w = newest;
      if (count === 0 || (frozen && clock - times[newest] > 1e-6)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); }
      times[w] = clock; newest = w;
      frozen = count === 1 || clock - lastFrozen >= every - 1e-6;
      if (frozen) lastFrozen = clock;
    },
    /** How much film the ring covers: the newest picture's time less the oldest's (fluid-turn-gl.js stats()). */
    covered() { return count > 1 ? times[newest] - times[(newest - count + 1 + 2 * slots) % slots] : 0; },
    forget,
  };
}

/** Steps of the jets' clock: 60 a second (TURN_SOLVE.rate; fluid-loop.js SEED_RATE). */
export const STEP = 1 / TURN_SOLVE.rate;
/**
 * Where the figure's film begins: so many steps before the clock's zero, so that the ring is full and steady over the
 * figure's two periods (its pictures then stand at whole sixths of a second).
 */
export const FILM_START = -14 * TURN_SOLVE.rate;

/**
 * The ring after the step that ends at the clock k/60 (k a whole number of steps), for a film that began at the step
 * `start`. The clock is counted as k/60, not summed step by step.
 */
export function ringAt(period, k, start = FILM_START) {
  const ring = createRing(period);
  for (let j = start; j <= k; j++) ring.keep(j / TURN_SOLVE.rate);
  return ring;
}

/**
 * Everything the figure draws at the step k (clock s = k/60) for the turn's own time tau (seconds): the times, the
 * ring, and the pictures that stand round a₁ (and round a₂ while w₂ > 0), with their ages (how long before s each was).
 */
export function lagState(k, tau, period = PERIOD, start = FILM_START) {
  const s = k / TURN_SOLVE.rate, t = turnTimes(s, tau, period), ring = ringAt(period, k, start);
  const { times, newest, count, slots } = ring;
  const b1 = turnBracket(times, newest, count, t.at);
  const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2) : null;
  const ages = Array.from({ length: slots }, (_, i) => {
    const back = (newest - i + slots) % slots;
    return back < count ? s - times[i] : null;
  });
  return { s, tau, period, ...t, ring, times: Float64Array.from(times), newest, count, slots, b1, b2, ages, covered: ring.covered() };
}

/** The moments in [from, to) at which the lag comes round to nothing: s = τ/2 + j·T/2. */
export function wrapsIn(tau, period, from, to) {
  const out = [], half = period / 2;
  let j = Math.ceil((from - tau / 2) / half - 1e-12);
  for (let s = tau / 2 + j * half; s < to - 1e-12; j++, s = tau / 2 + j * half) out.push(s);
  return out;
}

/**
 * A replay of a whole solve, as the engine runs it: 1,150 steps of 1/60 s from an empty
 * ring, the clock summed step by step as the engine sums it. Gives the ring at the end and the reading for τ = 1.5,
 * which a separate replay found to be: 42 pictures from 12.35 s to 19.1667 s, covered 6.8167 s; lag 0.8333, a₁ = 18.3333,
 * between the pictures of 18.1833 s and 18.35 s, mix 0.9. Also when the ring first covers the need (after step 396),
 * and by how much it fell short of it at the step before (shortBefore: in exact arithmetic step 395's cover is the
 * need itself; the clock, summed a sixtieth at a time, leaves it a round-off short).
 */
export function replaySolve(period = PERIOD, tau = 1.5) {
  const steps = turnSolveSteps(period), need = turnNeed(period), ring = createRing(period);
  let clock = 0, firstCover = -1, shortBefore = null;
  for (let k = 1; k <= steps; k++) {
    clock += 1 / TURN_SOLVE.rate;
    ring.keep(clock);
    if (firstCover < 0 && ring.count >= 3 && ring.covered() >= need) firstCover = k;
    else if (firstCover < 0) shortBefore = { step: k, by: need - ring.covered() };
  }
  const { times, newest, count, slots } = ring, oldest = (newest - count + 1 + 2 * slots) % slots;
  const t = turnTimes(clock, tau, period), b = turnBracket(times, newest, count, t.at);
  return {
    steps, clock, count, firstCover, shortBefore, covered: ring.covered(), oldestTime: times[oldest], newestTime: times[newest],
    lag: t.lag, at: t.at, bracket: b && { ta: times[b.a], tb: times[b.b], mix: b.mix, da: b.da, db: b.db },
  };
}

/** Checks of this file alone (no src/): the replay against the separate replay's numbers. Returns { ok, lines }. */
export function selfCheck() {
  const lines = [];
  let ok = true;
  const near = (name, got, want, tol) => {
    const good = Math.abs(got - want) <= tol;
    ok = ok && good;
    lines.push(`${good ? 'ok  ' : 'FAIL'} ${name}: ${got} (want ${want} ± ${tol})`);
  };
  near('turnSlots(6)', turnSlots(6), 42, 0);
  near('turnNeed(6)', turnNeed(6), 6.566667, 1e-6);
  near('turnSolveSteps(6)', turnSolveSteps(6), 1150, 0);
  for (const [T, n] of [[2, 424], [3, 605], [4, 787], [8, 1514], [12, 2240]]) near(`turnSolveSteps(${T})`, turnSolveSteps(T), n, 0);
  const r = replaySolve();
  near('replay: pictures at the end', r.count, 42, 0);
  near('replay: oldest picture (s)', r.oldestTime, 12.35, 1e-9);
  near('replay: newest picture (s)', r.newestTime, 19.166667, 1e-6);
  near('replay: covered (s)', r.covered, 6.816667, 1e-6);
  near('replay: first covers the need after step', r.firstCover, 396, 0);
  near('replay: lag at the end, tau 1.5', r.lag, 0.833333, 1e-6);
  near('replay: a1 at the end', r.at, 18.333333, 1e-6);
  near('replay: bracket from', r.bracket.ta, 18.183333, 1e-6);
  near('replay: bracket to', r.bracket.tb, 18.35, 1e-6);
  near('replay: bracket mix', r.bracket.mix, 0.9, 1e-6);
  const w = turnTimes(0.8, 1.5, 6);
  near('w2 at lag 0.1 (s = 0.8, tau 1.5)', w.w2, 0.84375, 1e-12);
  near('wraps in [0, 12) for tau 1.5', wrapsIn(1.5, 6, 0, 12).length, 4, 0);
  near('first wrap for tau 1.5', wrapsIn(1.5, 6, 0, 12)[0], 0.75, 1e-12);
  near('second wrap for tau 1.5', wrapsIn(1.5, 6, 0, 12)[1], 3.75, 1e-12);
  return { ok, lines };
}

/**
 * The copies above against the app's own src/tc-turn.js, on a grid of inputs. Node only: the module is imported here,
 * by a path made at run time, so the page's bundle never holds it. `src` overrides where src/ is (a file URL or path
 * ending in a slash). Resolves to { ok, cases, worst, lines }: worst is the largest difference found (0 when the copies
 * are the app's word for word).
 */
export async function compareWithApp(src = null) {
  const base = src || new URL('../../../../../src/', import.meta.url).href;
  const app = await import(base + 'tc-turn.js');
  let cases = 0, worst = 0;
  const lines = [], bad = [];
  const same = (name, a, b) => {
    cases++;
    const d = typeof a === 'number' && typeof b === 'number' ? (Number.isNaN(a) && Number.isNaN(b) ? 0 : Math.abs(a - b)) : (a === b ? 0 : Infinity);
    if (!(d === 0)) { worst = Math.max(worst, Number.isFinite(d) ? d : Infinity); if (bad.length < 8) bad.push(`${name}: ${a} against the app's ${b}`); }
  };
  same('TURN_SHOTS', TURN_SHOTS, app.TURN_SHOTS);
  same('TURN_FADE', TURN_FADE, app.TURN_FADE);
  same('TURN_AHEAD', TURN_AHEAD, app.TURN_AHEAD);
  for (const key of ['rate', 'sweeps', 'ramp', 'standMs']) same(`TURN_SOLVE.${key}`, TURN_SOLVE[key], app.TURN_SOLVE[key]);
  const periods = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10, 12, 18, 6.000001];
  for (const T of periods) {
    same(`turnEvery(${T})`, turnEvery(T), app.turnEvery(T));
    same(`turnSlots(${T})`, turnSlots(T), app.turnSlots(T));
    same(`turnNeed(${T})`, turnNeed(T), app.turnNeed(T));
    for (const sw of [0, 1, 2, 3]) same(`turnSolveSteps(${T}, ${sw})`, turnSolveSteps(T, sw), app.turnSolveSteps(T, sw));
  }
  for (const T of [2, 3, 4, 6, 8, 12]) {
    for (const tau of [0, 0.25, 0.5, 1, 1.5, 2, 3, 4.5, 5.999, T * 0.75]) {
      for (let i = 0; i <= 600; i++) {
        const s = -2 * T + (4 * T * i) / 600 + 1e-3 * Math.sin(i);
        same(`turnLag(${s}, ${tau}, ${T})`, turnLag(s, tau, T), app.turnLag(s, tau, T));
        const a = turnTimes(s, tau, T), b = app.turnTimes(s, tau, T);
        for (const key of ['lag', 'at', 'at2', 'w2']) same(`turnTimes(${s}, ${tau}, ${T}).${key}`, a[key], b[key]);
      }
    }
  }
  // the bracket, on rings replayed here, at times inside, at the ends, just past the newest and outside
  for (const T of [3, 6, 8]) {
    for (const k of [-830, -800, -700, 0, 1, 7, 45, 361, 719]) {
      const ring = ringAt(T, k);
      const { times, newest, count, slots } = ring, oldest = (newest - count + 1 + 2 * slots) % slots;
      const lo = times[oldest], hi = times[newest];
      const ats = [lo - 0.01, lo, hi, hi + 0.03, hi + 0.06, hi + 0.07];
      for (let i = 0; i <= 200; i++) ats.push(lo + ((hi - lo) * i) / 200);
      for (const at of ats) {
        for (const ahead of [undefined, 0, 0.06]) {
          const a = ahead === undefined ? turnBracket(times, newest, count, at) : turnBracket(times, newest, count, at, ahead);
          const b = ahead === undefined ? app.turnBracket(times, newest, count, at) : app.turnBracket(times, newest, count, at, ahead);
          if (!a || !b) { same(`turnBracket(T ${T}, k ${k}, at ${at}) null`, a === null, b === null); continue; }
          for (const key of ['a', 'b', 'mix', 'da', 'db']) same(`turnBracket(T ${T}, k ${k}, at ${at}).${key}`, a[key], b[key]);
        }
      }
    }
  }
  const ok = bad.length === 0;
  lines.push(`lag-core against src/tc-turn.js: ${cases} cases, ${ok ? 'all equal' : `${bad.length}+ differ`} (largest difference ${worst})`);
  for (const b of bad) lines.push('  ' + b);
  const own = selfCheck();
  lines.push(...own.lines.map((l) => '  ' + l));
  return { ok: ok && own.ok, cases, worst, lines };
}
