// jets-core.js — a small model, on the CPU, of the Jets under a time reversal: one fluid that runs forwards, a film of
// it run backwards in the copy across a wall, the flow of that copy drawn towards the film's, the solve, and the
// picture of two exposures. Pure: no DOM, so the figure (jets.js), code/sims.mjs and a check can all run it.
//
// It is a model of the app, not the app. The app runs the same passes on the GPU (src/fluid-gl-step.js,
// src/fluid-turn-gl.js) on a grid of 160 cells or more, over the surface's own piece and its copies. Here the surface is
// a strip of 96 × 48 square cells that wraps both ways: the left half [0, 1) × [0, 1) is the piece, whose fluid runs
// forwards; the right half [1, 2) × [0, 1) is its copy across a mirror ρ(x, y) = (2 − x, y) that turns time round,
// ρ(i) = NX − 1 − i in cells. The strip wraps, so ρ has two fixed lines: the wall in the middle (x = 1) and the strip's
// ends (x = 0 ≡ 2), a second wall of the same kind. The law asked of the copy (src/fluid-turn-gl.js:6-8):
//
//     ink(y, s) = ink(ρ⁻¹ y, τ − s),        flow(y, s) = −dρ · flow(ρ⁻¹ y, τ − s),     −dρ = diag(+1, −1)
//
// What is the app's, word for word (each with its source): the ring's sizes and the lag, the bracket of two kept
// pictures, the carry of the film's ink between them, the gain's ramp, the solve's length and its pace, the mark (a, v),
// the two exposures (turnOverOf), the zone and the reach, the jets' round (flash, dark part, sway, push, ink spot), and
// the order of the passes in a step. What is this model's own: the strip, its grid, one jet, double-precision numbers
// (the app keeps the film's ink in 8 bits with a cube-root code), no velocity clamp, no colours (one ink, its amount).
//
// The four designs (`mode`):
//   'sources'  dd1db773, Sat 19 Dec 2026: only the sources follow the reversal. The copy is an ordinary fluid whose jet
//              runs its round backwards (tcClock's `back`); no film.
//   'laid'     81296b31, Sun 20 Dec 2026: the film's ink LAID into the fluid's own ink in the copy, every step, by a
//              yes-or-no mark smoothed over two cells; the picture is the fluid's ink.
//   'hard'     the two exposures of ee0f1160 with a hard mark: a ∈ {0, 1}, v = 0 (the app's BAND zone 0 and reach 0).
//   'two'      ee0f1160, Sun 20 Dec 2026 (the app now): one forward fluid, never laid into; the picture is the fluid's
//              ink and the film's, each over the other by the smooth mark (a, v).
//
// The meters, read every fifteenth step and summed over each period of the jets' clock
// (24 readings a period, every 15 steps, as the app's turnLaw reads: so the two moments of agreement are readings)
//   flow, ink   the forward half's flow (ink) against itself a period before, |Δ|/|·| (root mean square): "the change
//               of the film from one period to the next", the film being a film of this fluid
//   cut         the step of the shown picture's ink across the middle wall, between the two cells either side of it,
//               against the same one-cell step 6 to 16 cells away from it (1: the wall is a place like any other). The
//               app's own meter of this is seamCut's peak (tools/check/helpers/turn-seam.mjs)
//   law         the shown picture at ρ y against the picture at y at the law's time s − lag(s) (≡ τ − s), the latest
//               such time: Σ|P(ρy, s) − P(y, s − lag)| / Σ P(y, s − lag), over every place. The app's own meter is
//               turnLaw's `turned` (tools/check/helpers/turn-law.mjs)
//   onward      the same against the time s − τ, as if the wall kept time's way (turnLaw's `onward`)
//   leak        (laid) how much of the forward half's ink is ink the film laid: the film's ink that crossed the wall

// ---- The app's numbers and functions, word for word -------------------------------------------------------------------

/** The period while a timing is on (src/tc-store.js:161, TC_PERIOD). */
export const T = 6;
/** A step of the fluid: the solve's rate (src/tc-turn.js:334, TURN_SOLVE.rate; src/fluid-loop.js:1366, SEED_RATE). */
export const RATE = 60;
export const DT = 1 / RATE;

// src/tc-turn.js:22-34
export const TURN_SHOTS = 36;
export const TURN_FADE = 0.4;
export const TURN_AHEAD = 0.06;
export const turnEvery = (period) => period / TURN_SHOTS;
export const turnSlots = (period) => TURN_SHOTS + Math.ceil(TURN_FADE / turnEvery(period)) + 3;
export const turnNeed = (period) => period + TURN_FADE + turnEvery(period);

// src/tc-turn.js:37-49
export function turnLag(clock, tau, period) {
  const x = (2 * clock - tau) % period;
  return x < 0 ? x + period : x;
}
export function turnTimes(clock, tau, period) {
  const lag = turnLag(clock, tau, period), at = clock - lag, x = lag / TURN_FADE;
  return { lag, at, at2: at - period, w2: x < 1 ? 1 - x * x * (3 - 2 * x) : 0 };
}

// src/tc-turn.js:60-71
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

// src/tc-turn.js:146, 151, 285-326
export const TURN_ZONE = Object.freeze({ radii: 1.5, depth: 0.5 });
export const TURN_REACH = Object.freeze({ depth: 0.75 });
export function turnShare(dist, zone, back) {
  const x = zone > 0 ? Math.max(0, Math.min(1, dist / zone)) : 1, r = 0.5 * x * (3 - x * x);
  return back ? 0.5 + 0.5 * r : 0.5 - 0.5 * r;
}
export function turnVis(dist, reach) {
  if (!(reach > 0)) return 0;
  const x = Math.max(0, Math.min(1, dist / reach));
  return 1 - x * x * (3 - 2 * x);
}
export function turnOverOf(y, f, a, v, g = 1) {
  const ya = Math.max(0, Math.min(1, y[3])), fa = Math.max(0, Math.min(1, g * f[3])), m = 1 + (v - 1) * g, out = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) out[i] = (1 - a) * (y[i] + v * g * f[i] * (1 - ya)) + a * (g * f[i] + m * y[i] * (1 - fa));
  return out;
}
export function turnReach(seams, zone = 0, scale = 1) {
  const want = seams && seams.depth > 0 ? TURN_REACH.depth * seams.depth * Math.max(0, scale) : 0;
  return Math.max(0, zone, want);
}
export function turnZone(seams, radius, scale = 1) {
  const want = TURN_ZONE.radii * Math.max(0, radius) * Math.max(0, scale);
  const most = seams && seams.depth > 0 ? TURN_ZONE.depth * seams.depth : want;
  return Math.max(0, Math.min(want, most));
}

// src/tc-turn.js:334-366
export const TURN_SOLVE = Object.freeze({ rate: 60, sweeps: 2, ramp: 0.6, standMs: 350 });
export const turnSolveSteps = (period, sweeps = TURN_SOLVE.sweeps) =>
  Math.ceil((turnNeed(period) + TURN_SOLVE.ramp + sweeps * period) * TURN_SOLVE.rate);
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

// The jets' round under a timing (src/jets.js:1416, 1446-1481, 1583-1607)
export const FLASH_UP = 0.07, FLASH_DOWN = 0.2;
const GOLD = 0.6180339887498949;
const smooth = (x) => x * x * (3 - 2 * x);
const fract = (x) => x - Math.floor(x);
export const flashAt = (ph) => (ph < FLASH_UP ? smooth(ph / FLASH_UP) : Math.exp(-(ph - FLASH_UP) / FLASH_DOWN));
export function darkAt(ph) {
  if (ph <= 0.46 || ph >= 0.94) return 0;
  if (ph < 0.50) return smooth((ph - 0.46) / 0.04);
  if (ph > 0.90) return smooth((0.94 - ph) / 0.04);
  return 1;
}
export function tcClock(period, tph, t, back = false) {
  const x = t - (tph || 0) * period, tl = back ? -x : x, ph = fract(tl / period);
  return { ph, a: 2 * Math.PI * ph, tl };
}

// The fluid's own numbers in the look the page opens in (`glow`, src/jets.js:84) at the default viscosity 0.75
// (src/viscosity.js), through resolveViscosityTuning (src/fluid-quality.js:898-927): velFade 0.992 → 0.986 a
// sixtieth, curl 6 → 3.75, smoothing 0.073 · res / 160 with res at least 96 (here 96: 0.0438). Ink fades 0.9955 a
// sixtieth (glow). 14 Jacobi sweeps from 0.8 of the last pressure (src/fluid-gl-step.js:1161-1175).
export const VISCOSITY = 0.75;
export function viscosityTuning({ velFade = 0.992, curl = 6, viscosity = VISCOSITY, simRes = 96 } = {}) {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const v = clamp(viscosity, 0, 1), res = Math.max(96, simRes);
  const fadeScale = v <= 0.5 ? (0.55 + 0.90 * v) : (1.0 + 3.0 * (v - 0.5));
  const curlMult = v <= 0.5 ? (2.2 - 2.4 * v) : (1.0 - 1.5 * (v - 0.5));
  const smoothBase = v <= 0.5 ? (0.006 * (v / 0.5)) : (0.006 + 0.134 * ((v - 0.5) / 0.5));
  return { velFade: clamp(1 - (1 - velFade) * fadeScale, 0.90, 0.9985), curl: Math.max(0, curl * curlMult), velSmooth: clamp(smoothBase * (res / 160), 0, 0.24) };
}
const TUNED = viscosityTuning();
export const VEL_FADE = TUNED.velFade;      // 0.986
export const CURL = TUNED.curl;             // 3.75
export const VEL_SMOOTH = TUNED.velSmooth;  // 0.0438
export const DYE_FADE = 0.9955;
export const JACOBI = 14, WARM = 0.8;
/** The jets: TUNE.speed (28 nozzle radii a second), TUNE.room (0.056 of a jet's square of surface), a cone's sway. */
export const SPEED = 28, ROOM = 0.056, SWAY = 0.45;

export const MODES = Object.freeze(['sources', 'laid', 'hard', 'two']);

// ---- The model ------------------------------------------------------------------------------------------------------

/**
 * One jet in the piece, near the middle wall and aimed at it, in the piece's units (its side is 1): `x, y` where it
 * stands, `angle` where it points (0: towards the wall), `r` its radius (TUNE.room of the piece's side).
 */
export const JET = Object.freeze({ x: 0.72, y: 0.5, angle: 0, r: ROOM });

/**
 * A strip of fluid with one wall that turns time round. Options: mode (MODES), tau (the turn's own time, seconds),
 * curl (vorticity confinement; 0 turns it off), jet (JET), NX × NY cells (NX even, the piece NY × NY).
 * Gives { step(), run(n), shown(), meter, clock, steps, gain, … }: see the end of the function.
 */
export function createJets({ mode = 'two', tau = 1.5, curl = CURL, jet = JET, NX = 96, NY = 48 } = {}) {
  if (!MODES.includes(mode)) throw new Error(`jets-core: no design is called ${mode}`);
  const N = NX * NY, H = NX / 2, h = 1 / NY;
  const film = mode !== 'sources';
  // fields: the flow (u, v) in the piece's units a second, at the cells' middles; the fluid's own ink c (laid by the
  // jet) and, in 'laid', the ink the film laid (l). The ink is an amount from 0 to 1 (the app's alpha).
  const u = new Float64Array(N), v = new Float64Array(N), c = new Float64Array(N), l = new Float64Array(N), p = new Float64Array(N);
  const u2 = new Float64Array(N), v2 = new Float64Array(N), c2 = new Float64Array(N), l2 = new Float64Array(N), p2 = new Float64Array(N);
  const hat = new Float64Array(N), hat2 = new Float64Array(N), crl = new Float64Array(N), div = new Float64Array(N);
  // neighbours on the torus
  const L = new Int32Array(N), R = new Int32Array(N), B = new Int32Array(N), Tp = new Int32Array(N);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i;
    L[k] = j * NX + (i + NX - 1) % NX; R[k] = j * NX + (i + 1) % NX;
    B[k] = ((j + NY - 1) % NY) * NX + i; Tp[k] = ((j + 1) % NY) * NX + i;
  }
  // bilinear weights at a point in cells (cell middles at i + 0.5), wrapped: idx[4], wts[4]
  const bi = new Int32Array(4), bw = new Float64Array(4);
  function weights(X, Y) {
    X -= 0.5; Y -= 0.5;
    let i0 = Math.floor(X), j0 = Math.floor(Y);
    const fx = X - i0, fy = Y - j0;
    if (i0 < 0 || i0 >= NX) i0 = ((i0 % NX) + NX) % NX;
    if (j0 < 0 || j0 >= NY) j0 = ((j0 % NY) + NY) % NY;
    const i1 = i0 + 1 === NX ? 0 : i0 + 1, r0 = j0 * NX, r1 = j0 + 1 === NY ? 0 : r0 + NX;
    bi[0] = r0 + i0; bi[1] = r0 + i1; bi[2] = r1 + i0; bi[3] = r1 + i1;
    bw[0] = (1 - fx) * (1 - fy); bw[1] = fx * (1 - fy); bw[2] = (1 - fx) * fy; bw[3] = fx * fy;
  }
  const at4 = (f) => bw[0] * f[bi[0]] + bw[1] * f[bi[1]] + bw[2] * f[bi[2]] + bw[3] * f[bi[3]];

  // ---- the mark: whose side a place is on (a) and how much of the other side it shows (v), by its distance to the
  // nearer wall (x = 1, or the ends x = 0 ≡ 2). The piece's depth is 0.5 (its middle is half a side from both walls).
  const seams = { depth: 0.5 };
  const zone = mode === 'hard' ? 0 : turnZone(seams, jet.r), reach = mode === 'hard' ? 0 : turnReach(seams, zone);
  const markA = new Float64Array(NX), markV = new Float64Array(NX), flowW = new Float64Array(NX), dist = new Float64Array(NX);
  for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * h, d = Math.min(x % 1, 1 - (x % 1)), back = i >= H;
    dist[i] = d;
    markA[i] = turnShare(d, zone, back);
    markV[i] = turnVis(d, reach);
  }
  if (mode === 'laid') {
    // 81296b31: a yes or a no for each cell, read one mip level down with linear filtering (lod 1: two cells a
    // texel), and the film all there is where that reached smoothstep(0.5, 0.9, ·) of it
    const lvl = new Float64Array(NX / 2);
    for (let q = 0; q < NX / 2; q++) lvl[q] = 0.5 * ((2 * q >= H ? 1 : 0) + (2 * q + 1 >= H ? 1 : 0));
    for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) / 2 - 0.5, q0 = Math.floor(x), f = x - q0, n = NX / 2;
      markA[i] = (1 - f) * lvl[((q0 % n) + n) % n] + f * lvl[(((q0 + 1) % n) + n) % n];
      markV[i] = 0;
    }
  }
  const sstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < NX; i++) flowW[i] = sstep(0.5, 0.9, markA[i]);   // (BAND.edge 0.9: src/fluid-turn-gl.js:61, 177-182)

  // ---- the ring: TURN_SHOTS pictures a period of the fluid's ink and flow, the newest always the fluid as it is now
  // (src/fluid-turn-gl.js:629-657, keep)
  const slots = turnSlots(T), every = turnEvery(T), need = turnNeed(T);
  const ringC = film ? Array.from({ length: slots }, () => new Float64Array(N)) : [];
  const ringU = film ? Array.from({ length: slots }, () => new Float64Array(N)) : [];
  const ringV = film ? Array.from({ length: slots }, () => new Float64Array(N)) : [];
  const times = new Float64Array(slots);
  let newest = -1, count = 0, frozen = true, lastFrozen = -1e9;
  const forget = () => { newest = -1; count = 0; frozen = true; lastFrozen = -1e9; };
  const covered = () => (count > 1 ? times[newest] - times[(newest - count + 1 + 2 * slots) % slots] : 0);
  function keep() {
    if (count > 0 && clock - times[newest] > 4 * every) forget();
    let w = newest;
    if (count === 0 || (frozen && clock - times[newest] > 1e-6)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); }
    const rc = ringC[w];
    if (mode === 'laid') for (let k = 0; k < N; k++) rc[k] = Math.min(1, c[k] + l[k]); else rc.set(c);
    ringU[w].set(u); ringV[w].set(v);
    times[w] = clock; newest = w;
    frozen = count === 1 || clock - lastFrozen >= every - 1e-6;
    if (frozen) lastFrozen = clock;
  }
  /** The pictures round the film's time for the clock now, or null (src/fluid-turn-gl.js:583-590, nowOf). */
  function nowOf() {
    const t = turnTimes(clock, tau, T);
    const b1 = turnBracket(times, newest, count, t.at);
    if (!b1) return null;
    const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2) : null;
    if (t.w2 > 0 && !b2) return null;
    return { b1, b2, w2: b2 ? t.w2 : 0, lag: t.lag };
  }
  /**
   * The film's ink at the place (X, Y) in cells, between the pictures b.a and b.b: each carried along the film's flow
   * by two short steps (the midpoint rule), then the two mixed (src/fluid-turn-gl.js:241-253, film()).
   */
  function filmAt(b, X, Y, k) {
    const UA = ringU[b.a], VA = ringV[b.a], UB = ringU[b.b], VB = ringV[b.b], s = 1 / h;
    const ka = 0.5 * b.mix, kb = 0.5 + 0.5 * b.mix;
    const fau = UA[k], fav = VA[k], fbu = UB[k], fbv = VB[k];
    // (the flow, as so many cells a second)
    let mx = X - 0.5 * b.da * s * ((1 - ka) * fau + ka * fbu), my = Y - 0.5 * b.da * s * ((1 - ka) * fav + ka * fbv);
    weights(mx, my);
    const xa = X - b.da * s * ((1 - ka) * at4(UA) + ka * at4(UB)), ya = Y - b.da * s * ((1 - ka) * at4(VA) + ka * at4(VB));
    mx = X + 0.5 * b.db * s * ((1 - kb) * fau + kb * fbu); my = Y + 0.5 * b.db * s * ((1 - kb) * fav + kb * fbv);
    weights(mx, my);
    const xb = X + b.db * s * ((1 - kb) * at4(UA) + kb * at4(UB)), yb = Y + b.db * s * ((1 - kb) * at4(VA) + kb * at4(VB));
    weights(xa, ya);
    const ia = at4(ringC[b.a]);
    weights(xb, yb);
    const ib = at4(ringC[b.b]);
    const m = Math.max(0, Math.min(1, b.mix));
    return (1 - m) * ia + m * ib;
  }
  /** The film's layer at every place: what the partner ρ⁻¹ y showed at the film's time (TURN_LAYER_FS). */
  const layerBuf = new Float64Array(N);
  function layerInto(out, now, from = 0, to = NX, cols = null) {
    const { b1, b2, w2 } = now;
    for (let j = 0; j < NY; j++) for (let i = from; i < to; i++) {
      if (cols && !cols[i]) continue;
      const k = j * NX + i, pi = NX - 1 - i, pk = j * NX + pi, X = pi + 0.5, Y = j + 0.5;
      let f = filmAt(b1, X, Y, pk);
      if (w2 > 0) f = (1 - w2) * f + w2 * filmAt(b2, X, Y, pk);
      out[k] = Math.max(0, Math.min(1, f));
    }
  }

  // ---- the jets: the piece's own, and its copy across the wall, whose round runs backwards
  const home = { x: jet.x, y: jet.y, ahead: [Math.cos(jet.angle), Math.sin(jet.angle)], tph: 0, back: false };
  home.left = [-home.ahead[1], home.ahead[0]];
  const copy = { x: 2 - jet.x, y: jet.y, ahead: [-home.ahead[0], home.ahead[1]], left: [-home.left[0], home.left[1]], tph: tau / T, back: true };
  const jets = [home, copy];
  let live = 0;                                             // (a jet comes in over FADE_SEC = 0.8 s: easeJets)
  function splat(jt) {
    const ck = tcClock(T, jt.tph, clock, jt.back), fl = flashAt(ck.ph), dark = darkAt(ck.ph);
    const wave = 0.58 + 1.05 * fl + 0.18 * dark, ang = SWAY * Math.sin(ck.a), lv = smooth(Math.max(0, Math.min(1, live)));
    const r = jet.r, speed = SPEED * r, push = ((speed * speed) / (2 * r)) * DT * wave * lv;
    const ca = push * Math.cos(ang), sa = push * Math.sin(ang);
    const px = ca * jt.ahead[0] + sa * jt.left[0], py = ca * jt.ahead[1] + sa * jt.left[1];
    const rv = Math.max(r, 1.15 * h), rd = Math.max(r * (0.34 + 0.66 * lv) * (0.8 + 0.45 * fl), 0.85 * h);
    const reachC = Math.ceil(Math.sqrt(14) * Math.max(rv, rd) / h) + 1, ci = Math.floor(jt.x / h), cj = Math.floor(jt.y / h);
    for (let dj = -reachC; dj <= reachC; dj++) for (let di = -reachC; di <= reachC; di++) {
      const i = ((ci + di) % NX + NX) % NX, j = ((cj + dj) % NY + NY) % NY, k = j * NX + i;
      let dx = (i + 0.5) * h - jt.x, dy = (j + 0.5) * h - jt.y;
      dx -= 2 * Math.round(dx / 2); dy -= Math.round(dy);
      const dd = dx * dx + dy * dy, argv = dd / (rv * rv), argd = dd / (rd * rd);
      if (argv < 14) { const g = Math.exp(-argv); u[k] += g * px; v[k] += g * py; }
      if (argd < 14) {
        const w = Math.exp(-argd);
        if (w > 1e-5) { const al = 1 - Math.exp(-Math.min(1.2, w) * 1.5); c[k] = Math.min(1, al + c[k] * (1 - al)); l[k] *= 1 - al; }
      }
    }
  }

  // ---- one step of 1/60 s, in the app's order
  let clock = 0, steps = 0, gain = 0, gainWas = 0, wholeAt = -1, readyAt = -1;
  const s60 = VEL_SMOOTH > 1e-4 ? Math.min(0.25, 1 - Math.pow(1 - Math.min(0.25, VEL_SMOOTH), DT * 60)) : 0;
  function step() {
    // feedJets: the clock, the jets' fade-in, and the packets (a copy shown as a film lays nothing: its jet is muted
    // once the gain is above 0; src/fluid-loop.js:1112-1141)
    clock += DT; steps++;
    live = Math.min(1, live + DT / 0.8);
    const mute = film && gain > 0;
    // turnDrive: the gain, once the ring covers a period and a little (src/fluid-loop.js:331-342)
    if (film) {
      const gone = Math.max(0, Math.min(0.1, clock - gainWas));
      gainWas = clock;
      const ready = count >= 3 && covered() >= need;
      if (ready && readyAt < 0) readyAt = steps;
      gain = ready ? Math.min(1, gain + gone / TURN_SOLVE.ramp) : 0;
      if (gain >= 1 && wholeAt < 0) wholeAt = steps;
    }
    // the splats
    splat(home);
    if (!mute) splat(copy);
    // turnFlow: the copy's flow drawn towards the film's, turned and against itself, before the projection
    // (TURN_VEL_FS: u ← mix(u, −dρ ũ(ρ⁻¹y), smoothstep(0.5, 0.9, a)·g), ũ a plain lerp of the two pictures)
    if (film && gain > 0) {
      const now = nowOf();
      if (now) {
        const { b1, b2, w2 } = now, m1 = Math.max(0, Math.min(1, b1.mix)), m2 = b2 ? Math.max(0, Math.min(1, b2.mix)) : 0;
        for (let i = 0; i < NX; i++) {
          const w = flowW[i] * gain;
          if (!(w > 0)) continue;
          for (let j = 0; j < NY; j++) {
            const k = j * NX + i, q = j * NX + (NX - 1 - i);
            let fu = (1 - m1) * ringU[b1.a][q] + m1 * ringU[b1.b][q], fv = (1 - m1) * ringV[b1.a][q] + m1 * ringV[b1.b][q];
            if (w2 > 0) {
              fu = (1 - w2) * fu + w2 * ((1 - m2) * ringU[b2.a][q] + m2 * ringU[b2.b][q]);
              fv = (1 - w2) * fv + w2 * ((1 - m2) * ringV[b2.a][q] + m2 * ringV[b2.b][q]);
            }
            u[k] = (1 - w) * u[k] + w * fu;          // −dρ: across the wall the flow keeps its sign,
            v[k] = (1 - w) * v[k] - w * fv;          // along it the flow turns
          }
        }
      }
    }
    // curl, and confinement with the smoothing towards the neighbours (CURL_FS, VORTICITY_FS), per cell
    for (let k = 0; k < N; k++) crl[k] = 0.5 * (v[R[k]] - v[L[k]]) - 0.5 * (u[Tp[k]] - u[B[k]]);
    for (let k = 0; k < N; k++) {
      let nx = u[k], ny = v[k];
      if (curl > 0) {
        const gx = 0.5 * (Math.abs(crl[R[k]]) - Math.abs(crl[L[k]])), gy = 0.5 * (Math.abs(crl[Tp[k]]) - Math.abs(crl[B[k]]));
        const len = Math.sqrt(gx * gx + gy * gy);
        if (len > 1e-6) { const amp = curl * crl[k] * DT / len; nx += gy * amp; ny -= gx * amp; }
      }
      if (s60 > 0) { nx += (0.25 * (u[L[k]] + u[R[k]] + u[B[k]] + u[Tp[k]]) - nx) * s60; ny += (0.25 * (v[L[k]] + v[R[k]] + v[B[k]] + v[Tp[k]]) - ny) * s60; }
      u2[k] = nx; v2[k] = ny;
    }
    u.set(u2); v.set(v2);
    // the projection: divergence, Jacobi from 0.8 of the last pressure, the gradient taken off (DIVERGENCE_FS,
    // PRESSURE_FS, GRAD_SUB_FS)
    for (let k = 0; k < N; k++) div[k] = 0.5 * ((u[R[k]] - u[L[k]]) + (v[Tp[k]] - v[B[k]]));
    for (let it = 0; it < JACOBI; it++) {
      const sc = it === 0 ? WARM : 1;
      for (let k = 0; k < N; k++) p2[k] = (sc * (p[R[k]] + p[L[k]] + p[Tp[k]] + p[B[k]]) - div[k]) / 4;
      p.set(p2);
    }
    for (let k = 0; k < N; k++) { u[k] -= 0.5 * (p[R[k]] - p[L[k]]); v[k] -= 0.5 * (p[Tp[k]] - p[B[k]]); }
    // the flow carried by itself, and its friction (ADVECT_VEL_FS)
    const fu = Math.pow(VEL_FADE, DT * 60), s = DT / h;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      weights(i + 0.5 - s * u[k], j + 0.5 - s * v[k]);
      u2[k] = fu * at4(u); v2[k] = fu * at4(v);
    }
    u.set(u2); v.set(v2);
    // the ink: a step back along the flow, then MacCormack's correction held between the four cells it came from, and
    // the fade (ADVECT_DYE_FS, MACCORMACK_DYE_FS)
    const fc = Math.pow(DYE_FADE, DT * 60);
    advectInk(c, c2, fc, s);
    if (mode === 'laid') advectInk(l, l2, fc, s);
    // 81296b31: the film's ink laid into the copy's ink (TURN_DYE_FS: o = mix(cur, film, w))
    if (mode === 'laid' && gain > 0) {
      const now = nowOf();
      if (now) {
        layerInto(layerBuf, now, H, NX);
        for (let i = 0; i < NX; i++) {
          const w = flowW[i] * gain;
          if (!(w > 0)) continue;
          for (let j = 0; j < NY; j++) { const k = j * NX + i; c[k] *= 1 - w; l[k] = (1 - w) * l[k] + w * layerBuf[k]; }
        }
      }
    }
    // keep: the fluid as it is now, for the ring
    if (film) keep();
    meter.read();
  }
  function advectInk(f, out, fade, s) {
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      weights(i + 0.5 - s * u[k], j + 0.5 - s * v[k]);
      hat[k] = Math.min(1, Math.max(0, at4(f)));
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, du = s * u[k], dv = s * v[k];
      weights(i + 0.5 + du, j + 0.5 + dv);
      const corr = hat[k] + 0.5 * (f[k] - at4(hat));
      weights(i + 0.5 - du, j + 0.5 - dv);
      const a = f[bi[0]], b = f[bi[1]], cc = f[bi[2]], d = f[bi[3]];
      const lo = Math.min(a, b, cc, d), hi = Math.max(a, b, cc, d);
      hat2[k] = Math.min(1, Math.max(0, fade * Math.min(hi, Math.max(lo, corr))));
    }
    f.set(hat2);
  }

  // ---- the picture: the fluid's ink (Y) and the film's (F), each over the other by the mark (turnOverOf at every
  // place; premultiplied, one ink, so the amounts are enough). kY and kF: how much of each the place shows.
  const showY = new Float64Array(N), showF = new Float64Array(N), showP = new Float64Array(N);
  // (kF below is 0 wherever a = 0 and v = 0: the forward side beyond the reach, or all of it under a hard mark)
  const showsFilm = Uint8Array.from(markA, (a, i) => (a > 0 || markV[i] > 0 ? 1 : 0));
  let shownStep = -1, shownGain = 0;
  /**
   * The picture at the clock now: { Y, F, P } (the fluid's own ink and the film's as shown, P = their sum, the amount),
   * each an array of NX × NY. In 'sources' P is the fluid's ink; in 'laid' the fluid's ink, F the part the film laid.
   */
  function shown() {
    if (shownStep === steps) return { Y: showY, F: showF, P: showP, gain: shownGain };
    shownStep = steps; shownGain = film ? gain : 0;
    if (mode === 'sources' || mode === 'laid' || !(gain > 0)) {
      for (let k = 0; k < N; k++) { showY[k] = c[k]; showF[k] = mode === 'laid' ? l[k] : 0; showP[k] = Math.min(1, showY[k] + showF[k]); }
      return { Y: showY, F: showF, P: showP, gain: shownGain };
    }
    const now = nowOf();
    if (!now) {
      for (let k = 0; k < N; k++) { showY[k] = c[k]; showF[k] = 0; showP[k] = c[k]; }
      return { Y: showY, F: showF, P: showP, gain: 0 };
    }
    layerInto(layerBuf, now, 0, NX, showsFilm);   // (a column whose picture takes none of the film skips it)
    const g = gain;
    for (let i = 0; i < NX; i++) {
      const a = markA[i], vv = markV[i], m = 1 + (vv - 1) * g;
      for (let j = 0; j < NY; j++) {
        const k = j * NX + i, ya = Math.max(0, Math.min(1, c[k])), F = showsFilm[i] ? layerBuf[k] : 0, fa = Math.max(0, Math.min(1, g * F));
        const kY = (1 - a) + a * m * (1 - fa), kF = (1 - a) * vv * g * (1 - ya) + a * g;
        showY[k] = kY * c[k]; showF[k] = kF * F; showP[k] = showY[k] + showF[k];
      }
    }
    return { Y: showY, F: showF, P: showP, gain: g };
  }

  // ---- the meters (see the head of the file)
  const PER = 24, EVERY_STEPS = 15, PSTEPS = T * RATE, half = H * NY;
  const pastP = Array.from({ length: PER + 1 }, () => new Float64Array(N));
  const pastU = Array.from({ length: PER + 1 }, () => new Float64Array(half));
  const pastV = Array.from({ length: PER + 1 }, () => new Float64Array(half));
  const pastC = Array.from({ length: PER + 1 }, () => new Float64Array(half));
  const pastSteps = new Int32Array(PER + 1).fill(-1);
  const blank = () => ({ flowD: 0, flowN: 0, inkD: 0, inkN: 0, flowR: 0, inkR: 0, nR: 0, seam: 0, away: 0, lawD: 0, lawN: 0, onD: 0, onN: 0, leakL: 0, leakT: 0, n: 0, cutAt: [] });
  const meter = {
    periods: [],                   // [{ k, flow, ink, cut, law, onward, leak, gain }] once each period ends
    cur: blank(), curK: 0,
    last: null,                    // the latest reading: { s, lag, cut, law }
    read() {
      if (steps % EVERY_STEPS) return;
      const n = steps / EVERY_STEPS, slot = n % (PER + 1), k = Math.floor((steps - 1) / PSTEPS);
      if (k !== this.curK) { this.close(); this.curK = k; }
      const acc = this.cur, { P } = shown();
      pastP[slot].set(P); pastSteps[slot] = steps;
      // the forward half, against itself a period before
      const pu = pastU[slot], pv = pastV[slot], pc = pastC[slot];
      for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < H; i++, q++) {
        const kk = j * NX + i; pu[q] = u[kk]; pv[q] = v[kk]; pc[q] = mode === 'laid' ? Math.min(1, c[kk] + l[kk]) : c[kk];
      }
      const before = (n - PER) % (PER + 1);
      if (n >= PER && pastSteps[before] === steps - PSTEPS) {
        let dU = 0, nU = 0, dC = 0, nC = 0;
        const bu = pastU[before], bv = pastV[before], bc = pastC[before];
        for (let q = 0; q < half; q++) {
          dU += (pu[q] - bu[q]) ** 2 + (pv[q] - bv[q]) ** 2; nU += pu[q] ** 2 + pv[q] ** 2;
          dC += (pc[q] - bc[q]) ** 2; nC += pc[q] ** 2;
        }
        if (nU > 0) { acc.flowR += Math.sqrt(dU / nU); acc.inkR += nC > 0 ? Math.sqrt(dC / nC) : 0; acc.nR++; }
      }
      // the cut at the middle wall: the step between the cells either side of it, against steps 6 to 16 cells away
      let seam = 0, away = 0, na = 0;
      for (let j = 0; j < NY; j++) {
        const r0 = j * NX;
        seam += Math.abs(P[r0 + H] - P[r0 + H - 1]);
        for (let o = 6; o < 16; o++) { away += Math.abs(P[r0 + H - 1 - o] - P[r0 + H - 2 - o]) + Math.abs(P[r0 + H + 1 + o] - P[r0 + H + o]); na += 2; }
      }
      acc.seam += seam / NY; acc.away += away / na;
      // the law: P(ρ y, s) against P(y, s − lag(s)), and against P(y, s − τ) (as if the wall kept time's way)
      // (counted in whole steps, so that a reading at a moment of agreement has a lag of 0 and not of a period)
      const tauSteps = Math.round(tau * RATE), lagSteps = (((2 * steps - tauSteps) % PSTEPS) + PSTEPS) % PSTEPS;
      const law = (back) => {
        if (back % EVERY_STEPS) return null;
        const m = n - back / EVERY_STEPS;
        if (m < 1) return null;
        const sl = m % (PER + 1);
        if (pastSteps[sl] !== steps - back) return null;
        const Q = pastP[sl];
        let d = 0, nn = 0;
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const kk = j * NX + i; d += Math.abs(P[j * NX + (NX - 1 - i)] - Q[kk]); nn += Q[kk]; }
        return [d, nn];
      };
      const lw = law(lagSteps), on = law(((tauSteps % PSTEPS) + PSTEPS) % PSTEPS || PSTEPS);
      if (lw) { acc.lawD += lw[0]; acc.lawN += lw[1]; }
      if (on) { acc.onD += on[0]; acc.onN += on[1]; }
      if (mode === 'laid') for (let j = 0; j < NY; j++) for (let i = 0; i < H; i++) { const kk = j * NX + i; acc.leakL += l[kk]; acc.leakT += c[kk] + l[kk]; }
      acc.n++;
      const cutNow = acc.away > 0 ? (seam / NY) / (acc.away / acc.n) : 0;
      acc.cutAt.push([+(clock % T).toFixed(4), seam / NY]);
      this.last = { s: clock, lag: lagSteps / RATE, cut: cutNow, law: lw && lw[1] > 0 ? lw[0] / lw[1] : null };
    },
    close() {
      const a = this.cur;
      if (a.n >= PER) {
        const awayMean = a.away / a.n;
        this.periods.push({
          k: this.curK,
          flow: a.nR ? a.flowR / a.nR : null, ink: a.nR ? a.inkR / a.nR : null,
          cut: a.away > 0 ? a.seam / a.away : null,
          law: a.lawN > 0 ? a.lawD / a.lawN : null, onward: a.onN > 0 ? a.onD / a.onN : null,
          leak: mode === 'laid' ? (a.leakT > 0 ? a.leakL / a.leakT : 0) : null,
          cutAt: a.cutAt.map(([s, st]) => [s, awayMean > 0 ? st / awayMean : 0]),
        });
      }
      this.cur = blank();
    },
  };

  return {
    NX, NY, H, h, N, mode, tau, zone, reach, curl, jet, home, copy,
    get clock() { return clock; }, get steps() { return steps; }, get gain() { return gain; },
    get readyAt() { return readyAt; }, get wholeAt() { return wholeAt; },
    ring: () => ({ kept: count, slots, covered: covered(), need, newest, times }),
    lagNow: () => turnLag(clock, tau, T),
    /** One step of the fluid (1/60 s). */
    step,
    /** n steps. */
    run(n) { for (let i = 0; i < n; i++) step(); },
    shown, meter,
    fields: { u, v, c, l, p },
    mark: { a: markA, v: markV, w: flowW, dist },
    jetState(jt) { const ck = tcClock(T, jt.tph, clock, jt.back); return { ph: ck.ph, flash: flashAt(ck.ph), angle: SWAY * Math.sin(ck.a) }; },
    muted: () => film && gain > 0,
  };
}

// ---- The experiments the page quotes ----------------------------------------------------------------------------------

/**
 * Each design run from rest for `periods` periods (the solve's 1,150 steps are its first 3.2 periods), with the meters'
 * numbers for every period that has a period before it (k ≥ 1; the k-th is the (k+1)-th period, from 6k to 6k + 6 s).
 * Deterministic for one JavaScript engine. With confinement on the fluid is chaotic, and two engines part in the third
 * figure from about the 13th period on (Node 26 against Chrome, on one machine); the 8 periods asked by default agree.
 * Gives { setup, solve, modes: { sources|laid|hard|two: { zone, reach, periods: [...], last (the last period),
 * agree: { at, cut, elsewhere, most } (the cut at the two moments of agreement in the last period, against the rest),
 * solve } } }.
 */
export function experiments({ periods = 8, tau = 1.5, curl = CURL, modes = MODES } = {}) {
  const out = { setup: null, solve: null, modes: {} };
  for (const mode of modes) {
    const sim = createJets({ mode, tau, curl });
    if (!out.setup) out.setup = { NX: sim.NX, NY: sim.NY, h: sim.h, T, tau, dt: DT, jet: { ...sim.jet }, curl, velFade: VEL_FADE, dyeFade: DYE_FADE, smooth: VEL_SMOOTH, jacobi: JACOBI, zone: null, reach: null };
    sim.run(periods * T * RATE);
    sim.meter.close();
    const per = sim.meter.periods.filter((q) => q.k >= 1).map(({ cutAt, ...q }) => q);
    const last = sim.meter.periods[sim.meter.periods.length - 1];
    // the cut at the two moments the sides agree (s = τ/2 and τ/2 + T/2) against the rest of the last period
    const agreeAt = [tau / 2, tau / 2 + T / 2].map((x) => ((x % T) + T) % T);
    const near = (s) => agreeAt.some((x) => Math.min(Math.abs(s - x), T - Math.abs(s - x)) < 1e-6);
    const atAgree = last.cutAt.filter(([s]) => near(s)).map(([, x]) => x), rest = last.cutAt.filter(([s]) => !near(s)).map(([, x]) => x);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    out.modes[mode] = {
      zone: sim.zone, reach: sim.reach, periods: per, last: per.length ? per[per.length - 1] : null,
      agree: { at: agreeAt, cut: mean(atAgree), elsewhere: mean(rest), most: rest.length ? Math.max(...rest) : null },
      solve: sim.mode === 'sources' ? null : { steps: turnSolveSteps(T), readyAt: sim.readyAt, wholeAt: sim.wholeAt },
    };
    if (mode === 'two') { out.setup.zone = sim.zone; out.setup.reach = sim.reach; }
    if (!out.solve && out.modes[mode].solve) out.solve = out.modes[mode].solve;
  }
  return out;
}

/**
 * Does the solve converge? One design (default the app's, two exposures) run for many periods with the app's vorticity
 * confinement and without it: the change of the film from one period to the next, period by period. With confinement
 * the forced fluid is chaotic and the change stops falling (a plateau); without it, it keeps falling at a steady ratio.
 * Gives { mode, periods, runs: [{ curl, flow: [..], ink: [..], law: [..], tail }] }, tail: over the last `last`
 * periods, the least, mean and most change of the flow, and the mean ratio of one period's change to the one before.
 */
export function plateau({ mode = 'two', periods = 24, last = 10, tau = 1.5, curls = [CURL, 0] } = {}) {
  const out = { mode, periods, last, runs: [] };
  for (const curl of curls) {
    const sim = createJets({ mode, tau, curl });
    sim.run(periods * T * RATE);
    sim.meter.close();
    const per = sim.meter.periods.filter((q) => q.k >= 1);
    const flow = per.map((q) => q.flow), ink = per.map((q) => q.ink), law = per.map((q) => q.law);
    const tail = flow.slice(-last), ratios = tail.slice(1).map((x, i) => x / tail[i]);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    out.runs.push({
      curl, flow, ink, law,
      tail: { least: Math.min(...tail), mean: mean(tail), most: Math.max(...tail), ratio: Math.exp(mean(ratios.map(Math.log))) },
    });
  }
  return out;
}

/**
 * The copies above against the app's own functions: pass the real modules ({ tcTurn: src/tc-turn.js, jets:
 * src/jets.js, quality: src/fluid-quality.js }) and get the largest difference of each over a sweep of inputs, and
 * whether all are 0. For code/check.mjs (the page's own checks import the app's src/ there; the figure never does).
 */
export function compareWithApp({ tcTurn, jets, quality }) {
  const diffs = {};
  const put = (name, d) => { diffs[name] = Math.max(diffs[name] || 0, d); };
  for (const period of [2, 3, 4, 6, 8, 12]) {
    put('turnEvery', Math.abs(turnEvery(period) - tcTurn.turnEvery(period)));
    put('turnSlots', Math.abs(turnSlots(period) - tcTurn.turnSlots(period)));
    put('turnNeed', Math.abs(turnNeed(period) - tcTurn.turnNeed(period)));
    put('turnSolveSteps', Math.abs(turnSolveSteps(period) - tcTurn.turnSolveSteps(period)));
    for (let s = -7; s <= 19; s += 0.0625) for (const tau of [0, 1, 1.5, 2, 3, 4.5]) {
      const a = turnTimes(s, tau, period), b = tcTurn.turnTimes(s, tau, period);
      put('turnTimes', Math.max(Math.abs(a.lag - b.lag), Math.abs(a.at - b.at), Math.abs(a.at2 - b.at2), Math.abs(a.w2 - b.w2)));
    }
  }
  const times = Float64Array.from({ length: 42 }, (_, i) => 12.35 + i / 6);
  for (let at = 12; at < 19.5; at += 0.01) for (const [newest, count] of [[41, 42], [20, 21], [5, 42], [1, 2]]) {
    const a = turnBracket(times, newest, count, at), b = tcTurn.turnBracket(times, newest, count, at);
    put('turnBracket', (a === null) !== (b === null) ? 1 : a ? Math.max(Math.abs(a.a - b.a), Math.abs(a.b - b.b), Math.abs(a.mix - b.mix), Math.abs(a.da - b.da), Math.abs(a.db - b.db)) : 0);
  }
  for (let d = 0; d <= 1; d += 0.01) for (const zone of [0, 0.084, 0.25]) for (const back of [false, true]) put('turnShare', Math.abs(turnShare(d, zone, back) - tcTurn.turnShare(d, zone, back)));
  for (let d = 0; d <= 1; d += 0.01) for (const reach of [0, 0.375, 0.50665]) put('turnVis', Math.abs(turnVis(d, reach) - tcTurn.turnVis(d, reach)));
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 2000; n++) {
    const y = [rnd(), rnd(), rnd(), rnd()], f = [rnd(), rnd(), rnd(), rnd()], a = rnd(), v = rnd(), g = rnd();
    const A = turnOverOf(y, f, a, v, g), Bv = tcTurn.turnOverOf(y, f, a, v, g);
    put('turnOverOf', Math.max(...A.map((x, i) => Math.abs(x - Bv[i]))));
  }
  for (const depth of [0.1, 0.5, 0.67554]) for (const r of [0, 0.02, 0.056, 0.2]) {
    const s = { depth }, z = turnZone(s, r), zr = tcTurn.turnZone(s, r);
    put('turnZone', Math.abs(z - zr));
    put('turnReach', Math.abs(turnReach(s, z) - tcTurn.turnReach(s, zr)));
  }
  for (const touch of [false, true]) {
    const a = createTurnPace(touch), b = tcTurn.createTurnPace(touch);
    let s = 11;
    const r2 = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 400; i++) { const f = i % 50 === 0 ? NaN : 8 + 40 * r2(); put('createTurnPace', Math.abs(a.next(f, 1000 / 60) - b.next(f, 1000 / 60))); }
  }
  for (let t = -13; t < 13; t += 0.05) for (const tph of [0, 0.25, 0.5]) for (const back of [false, true]) {
    const a = tcClock(6, tph, t, back), b = jets.tcClock(6, tph, t, back);
    put('tcClock', Math.max(Math.abs(a.ph - b.ph), Math.abs(a.tl - b.tl)));
    put('jetFlash', Math.abs(flashAt(fract(t / 4.6)) - jets.jetFlash(0, t)));
    put('jetDarkMix', Math.abs(darkAt(fract(t / 4.6)) - jets.jetDarkMix(0, t)));
  }
  const real = quality.resolveViscosityTuning({ velFade: 0.992, curl: 6, viscosity: VISCOSITY, simRes: 96 });
  put('viscosityTuning', Math.max(Math.abs(real.velFade - VEL_FADE), Math.abs(real.curl - CURL), Math.abs(real.velSmooth - VEL_SMOOTH)));
  return { diffs, ok: Object.values(diffs).every((d) => d === 0) };
}
