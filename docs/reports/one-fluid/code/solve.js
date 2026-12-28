// solve.js — solves a scene by the engine and hands over its film (films.js), a step at a time so that a page without a worker can do it between two pictures.
import { createStrip, createSolver, jetAt } from './engine.js';

/** The flow in the middle of each cell, from its two sides of each kind: by four of them, which leaves a wave that is a few cells long as high as it is. */
function middles(strip, f, out, at) {
  const { nx, ny, U } = strip;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * nx, m = nx - 1, u = (9 * (f[a + i] + f[a + ((i + 1) & m)]) - f[a + ((i - 1) & m)] - f[a + ((i + 2) & m)]) / 16;
    const b = U + a + i, v0 = f[b], v1 = f[b + nx], low = j > 0 ? f[b - nx] : -v1, high = j < ny - 1 ? f[b + 2 * nx] : -v0;
    out[at++] = u; out[at++] = (9 * (v0 + v1) - low - high) / 16;
  }
}

/** Yields after every step; ends with the film, after `scene.rounds` rounds or, where the scene says `until`, with the first round that changes the recording by less than that. `told(round)`: { n, of, change } after each round. */
export function* solveScene(scene, told = null) {
  const strip = createStrip(scene.grid), solver = createSolver(strip, scene), { N, T } = scene, rounds = scene.rounds || 7;
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < N; i++) { solver.step(); yield; }
    told?.({ n: r + 1, of: rounds, change: solver.rounds[r] });
    if (solver.rounds[r] < (scene.until || 0)) break;
  }
  const { nx, ny, w, h, d } = strip, blown = new Float32Array(2 * nx * ny * N);
  solver.film.forEach((f, n) => middles(strip, f, blown, 2 * nx * ny * n));
  return { blown, rounds: solver.rounds.slice(), nx, ny, w, h, d, N, T, m: solver.m };
}

/**
 * The step `n` of a solved scene, taken apart. `kept`: an object that keeps the scene's own film between two calls. Each part is a flow in the middle of the cells, or (parting) how much more flows out of a cell than into it.
 *   before    the blown half as the last step left it        push      what the jets add to it
 *   loose     with the push, and spread a little             parting   how much that parts or gathers
 *   blown     with the pressure's slope taken off: recorded  other     the recording at the mirrored moment, as it lies there
 *   caught    that one, mirrored and turned round            wind      the sum
 *   carried   the blown half, brought along by the wind      (what friction leaves of it is `keep`)
 */
export function anatomyOf(kept, scene, n) {
  const key = JSON.stringify(scene), { N, T } = scene;
  if (kept.key !== key) { const strip = createStrip(scene.grid), solver = createSolver(strip, scene); for (let i = 0; i < N * (scene.rounds || 7); i++) solver.step(); Object.assign(kept, { key, strip, solver }); }
  const { strip, solver } = kept, { film, slot, m, dt } = solver, { F } = strip, windOf = (i) => strip.add(film[slot(i)], strip.mirrorAndTurn(film[slot(m - 1 - i)], F()), F());
  const keep = Math.exp(-scene.friction * dt), before = strip.rub(strip.carry(film[slot(n - 1)], windOf(n - 1), dt, F()), scene.friction * dt), push = F();
  for (const jet of scene.jets) { const now = jetAt(jet, (n + 0.5) * dt, T); strip.push(push, now, now.force * dt); }
  const loose = strip.spread(strip.add(before, push, F()), (scene.viscosity * dt) / (strip.d * strip.d)), blown = film[slot(n)], other = film[slot(m - 1 - n)], caught = strip.mirrorAndTurn(other, F()), wind = strip.add(blown, caught, F());
  const whole = { before, push, loose, blown, other, caught, wind, carried: strip.carry(blown, wind, dt, F()) }, parts = { n, keep, nx: strip.nx, ny: strip.ny, w: strip.w, h: strip.h, d: strip.d, dt };
  for (const [name, f] of Object.entries(whole)) { parts[name] = new Float32Array(2 * strip.nx * strip.ny); middles(strip, f, parts[name], 0); }
  parts.parting = Float32Array.from(strip.parting(loose, new Float64Array(strip.nx * strip.ny)), (x) => x / strip.d);
  parts.most = strip.parting(blown, new Float64Array(strip.nx * strip.ny)).reduce((a, x) => Math.max(a, Math.abs(x / strip.d)), 0);
  return parts;
}

/**
 * The program run backward from the step `from` of a solved scene, each rule undone in turn and the last one first: the speeds sharpened where viscosity had evened them, the push taken back, the
 * friction undone, and all of it carried back along the same wind (which is known here, from the recording). The way there is run first, in that wind. `bare`: there and back without viscosity and
 * friction. Gives, for each step back, how fast the fluid is in each cell (0 to 255, by a root that shows slow places too), on the way there and in this run, and by how much the two differ, in parts of the flow where it is strongest.
 */
export function backwardOf(kept, scene, from, bare = false) {
  anatomyOf(kept, scene, 0);
  const { strip, solver } = kept, { film, slot, m, dt } = solver, { F, nx, ny } = strip, C = nx * ny, k = bare ? 0 : (scene.viscosity * dt) / (strip.d * strip.d), rubs = bare ? 0 : scene.friction * dt, two = new Float32Array(2 * C);
  const winds = Array.from({ length: from }, (_, i) => strip.add(film[slot(i)], strip.mirrorAndTurn(film[slot(m - 1 - i)], F()), F())), speeds = (f, out, at) => { middles(strip, f, two, 0); for (let c = 0; c < C; c++) out[at + c] = Math.min(255, 100 * Math.hypot(two[2 * c], two[2 * c + 1]) ** 0.65); };
  const push = (b, n, way) => { for (const jet of scene.jets) { const now = jetAt(jet, (n + 0.5) * dt, scene.T); strip.push(b, now, way * now.force * dt); } }, there = [film[slot(0)].slice()];
  for (let n = 1; n <= from; n++) { const b = strip.rub(strip.carry(there[n - 1], winds[n - 1], dt, F()), rubs); push(b, n, 1); there.push(strip.press(strip.spread(b, k))); }
  const told = new Uint8Array(from * C), run = new Uint8Array(from * C), off = [], strongest = Math.sqrt(Math.max(...there.map(strip.norm2))); let b = there[from].slice(), next = F();
  for (let n = from, i = 0; n > 0; n--, i++) {
    speeds(there[n], told, i * C); speeds(b, run, i * C); off.push(Math.sqrt(strip.apart2(b, there[n])) / strongest);
    strip.spread(b, -k); push(b, n, -1);
    strip.rub(strip.carry(b, winds[n - 1], -dt, next), -rubs); [b, next] = [next, b]; strip.press(b);
  }
  return { nx, ny, from, dt, told, run, off };
}
