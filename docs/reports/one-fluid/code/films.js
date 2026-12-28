// films.js — films of small scenes, solved away from the page's own thread and kept.
//
// A film is one period of a scene (engine.js), as the figures want it: the flow in the middle of each cell (units a second), for each of its N steps.
//   { scene, nx, ny, w, h, d, N, T, m, rounds, blown }      blown: Float32Array(N * nx * ny * 2)
// Only the blown half is kept. The caught half is that one in the mirror, at the mirrored moment and turned round, and the wind is their sum: here as in the engine.
import { makeWorker } from './make-worker.js';
import { solveScene, anatomyOf, backwardOf } from './solve.js';

export const mod = (x, n) => ((x % n) + n) % n;
const shares = (film) => film.scene.shares !== false;

/** One step of a part of the film ('blown', 'caught' or 'wind'), whole: into `out`. */
export function layerOf({ nx, ny, N, m, blown, scene }, part, n, out) {
  const C = 2 * nx * ny, to = n * C, from = mod(m - 1 - n, N) * C, own = part !== 'caught', other = part === 'caught' || (part === 'wind' && scene.shares !== false);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = 2 * (j * nx + i), r = from + 2 * (j * nx + nx - 1 - i);
    out[c] = (own ? blown[to + c] : 0) + (other ? blown[r] : 0); out[c + 1] = (own ? blown[to + c + 1] : 0) - (other ? blown[r + 1] : 0);
  }
  return out;
}

/** Films that are kept, the last used at the end. One takes ten megabytes. */
const ROOM = globalThis.matchMedia?.('(pointer: coarse)').matches ? 4 : 8;
const kept = new Map(), waiting = new Map(), order = [];
let worker = null, alone = false, busy = null;

function hire() {
  if (worker || alone) return;
  try { worker = makeWorker(); } catch { worker = null; }
  if (!worker) { alone = true; return; }
  worker.onmessage = ({ data }) => {
    if (data.anatomy) { answers.get(data.anatomy)?.(data.parts); answers.delete(data.anatomy); return; }
    const job = waiting.get(data.key);
    if (!job) return;
    if (data.round) { for (const f of job.hear) f(data.round); return; }
    done(job, data.film);
  };
  // (a page that may not start a worker solves by itself)
  worker.onerror = () => { worker = null; alone = true; if (busy) begin(busy); };
}
function done(job, bare) {
  const film = { scene: job.scene, ...bare };
  waiting.delete(job.key); kept.set(job.key, film); busy = null;
  while (kept.size > ROOM) kept.delete(kept.keys().next().value);
  job.resolve(film); next();
}
function begin(job) {
  busy = job;
  if (worker) { worker.postMessage({ key: job.key, scene: job.scene }); return; }
  const run = solveScene(job.scene, (round) => { for (const f of job.hear) f(round); });
  const slice = () => { const until = performance.now() + 9; let r; do r = run.next(); while (!r.done && performance.now() < until); if (r.done) done(job, r.value); else setTimeout(slice, 0); };
  slice();
}
function next() { if (!busy && order.length) { const job = order.shift(); if (waiting.has(job.key)) begin(job); else next(); } }

/** The film of a scene, once it is solved. `hear(round)`: told of each round of the solve, { n, of, change }. `first`: before the others that wait. */
export function filmFor(scene, { hear = null, first = false } = {}) {
  hire();
  const key = JSON.stringify(scene);
  if (kept.has(key)) { const film = kept.get(key); kept.delete(key); kept.set(key, film); return Promise.resolve(film); }
  let job = waiting.get(key);
  if (!job) {
    job = { key, scene, hear: new Set() };
    job.promise = new Promise((resolve) => { job.resolve = resolve; });
    waiting.set(key, job);
    if (first) order.unshift(job); else order.push(job);
  } else if (first && order.includes(job)) { order.splice(order.indexOf(job), 1); order.unshift(job); }
  if (hear) job.hear.add(hear);
  next();
  return job.promise;
}
/** Nobody wants this film any more: it is given up where it has not been begun. */
export function letGo(scene) { const key = JSON.stringify(scene), job = waiting.get(key); if (job && job !== busy) { waiting.delete(key); order.splice(order.indexOf(job), 1); } }

/** The flow of a film at a place and a moment (seconds): `part` is 'blown', 'caught' or 'wind'. Units a second. */
export function flowAt(film, part, x, y, t, out = [0, 0]) {
  const { nx, ny, d, N, T, blown, m } = film, C = 2 * nx * ny, own = part !== 'caught', other = part === 'caught' || (part === 'wind' && shares(film));
  let u = 0, v = 0;
  for (const back of own && other ? [false, true] : [other]) {
    // (the caught half at x and t is the blown one at -x and the mirrored moment, turned round)
    const s = mod((back ? m * T / N - t : t) * N / T - 0.5, N), n0 = Math.floor(s), a = s - n0, n1 = (n0 + 1) % N, X = (back ? -x : x) / d + 0.5 * nx - 0.5, Y = Math.max(0, Math.min(ny - 1, y / d + 0.5 * ny - 0.5));
    const l = Math.floor(X), p = X - l, i0 = mod(l, nx), i1 = (i0 + 1) % nx, j0 = Math.min(ny - 2, Math.floor(Y)), q = Y - j0, sign = back ? -1 : 1;
    for (let k = 0; k < 8; k++) {
      const c = (k & 1 ? n1 : n0) * C + 2 * ((k & 2 ? j0 + 1 : j0) * nx + (k & 4 ? i1 : i0)), z = (k & 1 ? a : 1 - a) * (k & 2 ? q : 1 - q) * (k & 4 ? p : 1 - p);
      u += z * blown[c]; v += sign * z * blown[c + 1];
    }
  }
  out[0] = u; out[1] = v;
  return out;
}

/** The way a drop goes with the wind from the place [x, y] at the moment t, for `span` seconds (below 0: the way it came): [x, y, t] at every `every` seconds. */
export function pathOf(film, x, y, t, span, { part = 'wind', every = film.T / film.N } = {}) {
  const n = Math.max(1, Math.round(Math.abs(span) / every)), h = span / n, out = [[x, y, t]], a = [0, 0], b = [0, 0], top = 0.5 * film.h - 1e-4;
  for (let i = 0; i < n; i++) {
    flowAt(film, part, x, y, t, a); flowAt(film, part, x + 0.5 * h * a[0], y + 0.5 * h * a[1], t + 0.5 * h, b);
    x += h * b[0]; y = Math.max(-top, Math.min(top, y + h * b[1])); t += h; out.push([x, y, t]);
  }
  return out;
}

/**
 * One step of a scene taken apart: every field that the engine has between its rules, for the step `n` of the solved film (solve.js, anatomyOf). `back`: instead of that the program
 * run backward from there (backwardOf), without viscosity and friction where `back` is { bare: true }. Solved by the worker, which keeps the scene's own film for it.
 */
let asked = 0; const answers = new Map(); let own = null;
export function anatomy(scene, n, back = null) {
  hire();
  if (worker) return new Promise((resolve) => { const id = ++asked; answers.set(id, resolve); worker.postMessage({ anatomy: id, back, scene, n }); });
  return new Promise((resolve) => setTimeout(() => resolve(back ? backwardOf(own ||= {}, scene, n, back.bare) : anatomyOf(own ||= {}, scene, n)), 0));
}
