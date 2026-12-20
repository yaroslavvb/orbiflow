// tc-turn.js — the film run backwards ("Time + Color" with a time reversal): its times and its colours. Pure.
//
// A value of the assignment may turn time round (tc-kernel.js). The law then asks of a copy g · piece whose value
// turns it:     ink(g x, s) = σ(g) · ink(x, τ(g) − s),
// the home copy's film run backwards. A fluid does not run backwards: it loses its motion to friction and its ink to
// mixing whichever way a film of it is shown. A film of it does. So the engine (fluid-turn-gl.js) works the fluid out
// in the half of the copies that run forwards, keeps one period of that film, and shows it in the other half, each
// place y of a copy that runs backwards having what the place ρ⁻¹ y showed at the time τ(ρ) − s, with ρ one symmetry
// that turns time round (tc-kernel.js, tcTurnOf).
//
// The film is periodic where the fluid has settled, so of the times τ − s + k T the one read is the last that has
// been: s − lag, with lag = (2 s − τ) mod T. The lag grows twice as fast as the clock and comes round to nothing twice
// in a period, at the moments s = τ/2 and τ/2 + T/2: there a copy that runs backwards shows its partner as it is now,
// and the two sides of a mirror that turns time round agree. A fluid that never quite repeats makes the film jump
// where the lag comes round; the first TURN_FADE of lag after it the film of one period before is shown too, less
// and less of it.

/** How many walls of the surface's own piece the walk of a turn may have (fluid-turn-gl.js keeps them in a shader's arrays). */
export const TURN_MAX_WALLS = 40;
/** How many pictures of the fluid are kept in a period. Between two of them the ink is carried along the film's own flow. */
export const TURN_SHOTS = 36;
/** How much lag the film takes to change over where its time comes round (seconds of the film). */
export const TURN_FADE = 0.4;
/** How far past the newest picture the film may be read: the ink is carried on along the flow (seconds). */
export const TURN_AHEAD = 0.06;

/** The time between two kept pictures (seconds), and how many places the ring has. */
export const turnEvery = (period) => period / TURN_SHOTS;
export const turnSlots = (period) => TURN_SHOTS + Math.ceil(TURN_FADE / turnEvery(period)) + 3;
/** How much film must be kept before a copy can be shown backwards at every moment (seconds). */
export const turnNeed = (period) => period + TURN_FADE + turnEvery(period);

/** How long ago the film's time for the clock `s` was: (2 s − τ) mod T, in [0, T). */
export function turnLag(clock, tau, period) {
  const x = (2 * clock - tau) % period;
  return x < 0 ? x + period : x;
}

/**
 * What a copy that runs backwards shows at the clock's time: the film at `at`, and by `w2` of it the film one period
 * before (`at2`), while the lag has just come round. `tau`: the turn's own time, at · part (seconds).
 */
export function turnTimes(clock, tau, period) {
  const lag = turnLag(clock, tau, period), at = clock - lag, x = lag / TURN_FADE;
  return { lag, at, at2: at - period, w2: x < 1 ? 1 - x * x * (3 - 2 * x) : 0 };
}

/**
 * Which two kept pictures stand round the time `at`: { a, b, mix, da, db } with a and b places in the ring (a the
 * earlier), mix how far from a to b, and da = at − (a's time), db = (b's time) − at in seconds, the ways along which
 * the ink is carried from each. Past the newest picture by up to `ahead` the last two are given, with mix over 1 and
 * db below 0: the ink is carried on from the newest. Null where the ring does not hold the time.
 * `times[k]`: when the picture at the place k was taken; `newest`: the place of the last one; `count`: how many are kept.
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

const hueOf = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!(d > 1e-4)) return null;
  const h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h / 6) % 1 + 1) % 1;
};

/**
 * How a turn that moves the colours changes an ink, as jets.js recolours a stroke (tcRecolour): the ink nearest in
 * hue to the colour c takes the hue of the colour perm[c]. [[hue of c, how far its hue is turned]…], in turns of the
 * colour wheel; null where the turn moves no colour. `inkOf(n, c)`: the ink of the colour c of n (jets.js, tcInk).
 */
export function turnHues(n, perm, inkOf) {
  if (!(n > 1) || !perm || typeof inkOf !== 'function') return null;
  const hues = [];
  for (let c = 0; c < n; c++) {
    const k = inkOf(n, c);
    hues.push(hueOf(0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2])));
  }
  const out = [];
  for (let c = 0; c < n && out.length < 8; c++) {
    const to = perm[c];
    if (hues[c] === null) continue;
    const shift = to === c || hues[to] === null || hues[to] === undefined ? 0 : ((hues[to] - hues[c]) % 1 + 1) % 1;
    out.push([hues[c], shift]);
  }
  return out.some((h) => h[1] !== 0) ? out : null;
}

/**
 * The turn of a piece of the fluid where the engine can work it (fluid-turn-gl.js), or null: a flat torus whose turn
 * is a whole shuffle of it, or a piece of the hyperbolic plane with walls. A sphere, a frieze and a rosette keep the
 * reversal in their sources alone.
 */
export function turnFor(domain) {
  const t = domain && domain.tc && domain.tc.turn ? domain.tc.turn : null;
  if (!t) return null;
  if (domain.kind === 'E') return !domain.frieze && !domain.rosette && t.flat && t.lat ? t : null;
  if (domain.kind === 'H') return t.kind === 'H' && Array.isArray(domain.walls) && domain.walls.length ? t : null;
  return null;
}

// The solve. The two halves are one fluid and its film, and each is given by the other: the film is of the fluid, and
// the fluid feels the film's flow across every wall between the two. It is found by running the fluid on: once round
// the period and a little for a first film (the copies that run backwards are fluid as the others are till then), the
// film faded in over TURN_SOLVE.ramp seconds, and then `sweeps` periods more, in each of which the film is of a fluid
// that had the last film beside it. Friction and the fading of the ink make each round's change smaller than the last.
// The fluid is run at several steps to a frame for it, as many as the frames can take and stay on time.
export const TURN_SOLVE = Object.freeze({ rate: 60, sweeps: 2, ramp: 0.6, standMs: 350 });

/** How many steps of the fluid the solve takes, for a period in seconds. */
export const turnSolveSteps = (period, sweeps = TURN_SOLVE.sweeps) =>
  Math.ceil((turnNeed(period) + TURN_SOLVE.ramp + sweeps * period) * TURN_SOLVE.rate);

/**
 * How many steps of the fluid a frame of the solve takes: it begins with a few, takes one more after six frames that
 * came on time, and one fewer after a frame that came late. `touch`: a phone or a tablet, which begins with fewer and
 * stops at fewer.
 *   next(frameMs, dueMs)   the time since the last frame of the solve, and the time a picture is given (ms; a sixtieth
 *                          of a second where it is not said). Gives the steps to take. No reading for the first
 *                          frame, or for one after a rest.
 * A frame is on time or late beside the shortest frame this solve has had, where that is longer than a picture's
 * time: on a screen that gives 30 pictures a second every frame is late by the page's own measure, whatever the solve
 * asks of it, and a solve that took that for its own doing went at one step a frame, half as fast as the fluid itself
 * (39 s where a screen of 60 took 3; Sun 20 Dec 2026).
 */
export function createTurnPace(touch = false) {
  const most = touch ? 4 : 8;
  let n = touch ? 2 : 3, good = 0, least = Infinity;
  return {
    get n() { return n; },
    next(frameMs, dueMs = 1000 / 60) {
      if (!(frameMs > 0) || frameMs > 250) return n;
      const due = dueMs > 4 ? dueMs : 1000 / 60;
      least = Math.min(least, Math.max(due, frameMs));
      if (frameMs > 1.6 * least) { n = Math.max(1, n - 1); good = 0; }
      else if (frameMs < 1.25 * least && ++good >= 6) { n = Math.min(most, n + 1); good = 0; }
      return n;
    },
  };
}
