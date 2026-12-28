// solve.js — solves a scene by the engine, and gives what the figures want of it: its film (films.js), one step taken apart, and the program run backward.
// What takes long yields after every step, so that whoever has it done can stop, or do something else in between (desk.js).
import { createStrip, createSolver, jetAt, windAt } from './engine.js';

/** The flow in the middle of each cell, from its two sides of each kind: by four of them, which leaves a wave that is a few cells long as high as it is. */
function middles(strip, f, out, at) {
  const { nx, ny, U } = strip;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * nx, m = nx - 1, u = (9 * (f[a + i] + f[a + ((i + 1) & m)]) - f[a + ((i - 1) & m)] - f[a + ((i + 2) & m)]) / 16;
    const b = U + a + i, v0 = f[b], v1 = f[b + nx], low = j > 0 ? f[b - nx] : -v1, high = j < ny - 1 ? f[b + 2 * nx] : -v0;
    out[at++] = u; out[at++] = (9 * (v0 + v1) - low - high) / 16;
  }
}

/** The solve: { strip, solver }, after `scene.rounds` rounds or, where the scene says `until`, with the first round that changes the recording by less than that. `told(round)`: { n, of, change } after each. */
export function* solved(scene, told = null) {
  const strip = createStrip(scene.grid), solver = createSolver(strip, scene), { film } = solver, { N, T, rounds } = scene, few = Math.round(0.3 * N / T); let tail = [];
  for (let r = 0; r < rounds; r++) {
    tail = film.slice(N - few).map((f) => f.slice());
    for (let i = 0; i < N; i++) { solver.step(); yield; }
    told?.({ n: r + 1, of: rounds, change: solver.rounds[r] });
    if (solver.rounds[r] < (scene.until || 0)) break;
  }
  // The loop is closed: its first step went on from the end of the round before, so over the last few steps the film goes over into that end. (Where the flow repeats, the two are the same.)
  tail.forEach((was, k) => { const f = film[N - few + k], a = (k + 1) / few; for (let i = 0; i < f.length; i++) f[i] += a * (was[i] - f[i]); });
  return { strip, solver };
}

/** The film of a solved scene: the blown half in the middle of the cells, at every step of the loop, and how the solve went. */
export function filmOf({ strip, solver }, { N, T }) {
  const { nx, ny, w, h, d } = strip, blown = new Float32Array(2 * nx * ny * N);
  solver.film.forEach((f, n) => middles(strip, f, blown, 2 * nx * ny * n));
  return { blown, rounds: solver.rounds.slice(), nx, ny, w, h, d, N, T, m: solver.m };
}

/**
 * The step `n` of a solved scene, taken apart. Each part is a flow in the middle of the cells, or (parting) how much more flows out of a cell than into it.
 *   before    the blown half as the last step left it        push      what the jets add to it
 *   loose     with the push, and spread a little             parting   how much that parts or gathers
 *   blown     with the pressure's slope taken off: recorded  other     the recording at the mirrored moment, as it lies there
 *   caught    that one, mirrored and turned round            wind      the sum
 *   carried   the blown half, brought along by the wind      (what friction leaves of it is `keep`)
 */
export function anatomyOf({ strip, solver }, scene, n) {
  const { film, slot, m, dt } = solver, { F, nx, ny, w, h, d } = strip, wind = windAt(strip, film, m, n);
  const before = strip.rub(strip.carry(film[slot(n - 1)], windAt(strip, film, m, n - 1), dt, F()), scene.friction * dt), push = F();
  for (const jet of scene.jets) { const now = jetAt(jet, (n + 0.5) * dt, scene.T); strip.push(push, now, now.force * dt); }
  const loose = strip.spread(strip.add(before, push, F()), (scene.viscosity * dt) / (d * d)), blown = film[slot(n)], other = film[slot(m - 1 - n)];
  const whole = { before, push, loose, blown, other, caught: strip.mirrorAndTurn(other, F()), wind, carried: strip.carry(blown, wind, dt, F()) }, parts = { n, keep: Math.exp(-scene.friction * dt), nx, ny, w, h, d, dt };
  for (const [name, f] of Object.entries(whole)) { parts[name] = new Float32Array(2 * nx * ny); middles(strip, f, parts[name], 0); }
  parts.parting = Float32Array.from(strip.parting(loose, new Float64Array(nx * ny)), (x) => x / d);
  parts.most = strip.parting(blown, new Float64Array(nx * ny)).reduce((a, x) => Math.max(a, Math.abs(x / d)), 0);
  return parts;
}

/**
 * The program run backward from the step `from` of a solved scene, each rule undone in turn and the last one first: the speeds sharpened where viscosity had evened them, the push taken back, the
 * friction undone, and all of it carried back along the same wind (which is known here, from the recording). The way there is run first, in that wind. `bare`: there and back without viscosity and
 * friction. Gives, for each step back, how fast the fluid is in each cell (0 to 255, by a root that shows slow places too), on the way there and in this run, and by how much the two differ, in
 * parts of the flow where it is strongest.
 */
export function* backwardOf({ strip, solver }, scene, from, bare = false) {
  const { film, m, dt } = solver, { F, nx, ny } = strip, C = nx * ny, k = bare ? 0 : (scene.viscosity * dt) / (strip.d * strip.d), rubs = bare ? 0 : scene.friction * dt, two = new Float32Array(2 * C);
  const winds = Array.from({ length: from }, (_, i) => windAt(strip, film, m, i)), speeds = (f, out, at) => { middles(strip, f, two, 0); for (let c = 0; c < C; c++) out[at + c] = Math.min(255, 100 * Math.hypot(two[2 * c], two[2 * c + 1]) ** 0.65); };
  const push = (b, n, way) => { for (const jet of scene.jets) { const now = jetAt(jet, (n + 0.5) * dt, scene.T); strip.push(b, now, way * now.force * dt); } }, there = [film[0].slice()];
  for (let n = 1; n <= from; n++) { const b = strip.rub(strip.carry(there[n - 1], winds[n - 1], dt, F()), rubs); push(b, n, 1); there.push(strip.press(strip.spread(b, k))); yield; }
  const told = new Uint8Array(from * C), run = new Uint8Array(from * C), off = [], strongest = Math.sqrt(Math.max(...there.map(strip.norm2))); let b = there[from].slice(), next = F();
  for (let n = from, i = 0; n > 0; n--, i++) {
    speeds(there[n], told, i * C); speeds(b, run, i * C); off.push(Math.sqrt(strip.apart2(b, there[n])) / strongest);
    strip.spread(b, -k); push(b, n, -1);
    strip.rub(strip.carry(b, winds[n - 1], -dt, next), -rubs); [b, next] = [next, b]; strip.press(b); yield;
  }
  return { nx, ny, from, dt, told, run, off };
}
