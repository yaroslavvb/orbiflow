// films.js — films of small scenes, solved away from the page's own thread and kept, and what can be read in them.
//
// A film is one period of a scene (engine.js), as the figures want it: the flow in the middle of each cell (tiles a second), for each of its N steps.
//   { scene, nx, ny, w, h, d, N, T, m, rounds, blown }      blown: Float32Array(N * nx * ny * 2)
// Only the blown half is kept. The caught half is that one in the mirror, at the mirrored moment and turned round, and the wind is their sum: here as in the engine.
import { makeWorker } from './make-worker.js';
import { createDesk } from './desk.js';

export const mod = (x, n) => ((x % n) + n) % n;

// ---- asking
let worker = null, desk = null, ids = 0;
const open = new Map();                                              // (what has been asked and not answered yet, by its number)
function hear({ id, round, film, parts }) {
  const q = open.get(id);
  if (!q) return;
  if (round) { q.round?.(round); return; }
  open.delete(id); q.resolve(film || parts);
}
/** Whoever does the work: a worker. A page that may not start one, or whose worker dies, does it itself, and what was asked of the worker is asked again. */
function send(message) {
  if (!worker && !desk) {
    try { worker = makeWorker(); } catch { worker = null; }
    if (!worker) desk = createDesk(hear);
    else {
      worker.onmessage = ({ data }) => hear(data);
      worker.onerror = () => { worker?.terminate(); worker = null; desk = createDesk(hear); for (const q of open.values()) desk(q.message); };
    }
  }
  if (worker) worker.postMessage(message); else desk(message);
}
function ask(message, round = null) {
  const id = ++ids;
  return { id, answer: new Promise((resolve) => { open.set(id, { message: { id, ...message }, round, resolve }); send({ id, ...message }); }) };
}

/** How much of films is kept, the last used at the end (bytes): one takes 15 to 47 megabytes. */
const ROOM = globalThis.matchMedia?.('(pointer: coarse)').matches ? 7e7 : 2e8;
const kept = new Map(), wanted = new Map();                          // (films by their scene; and those that are being made: { id, askers, hears, film })

/** The film of a scene, once it is solved. `hear(round)`: told of each round of the solve, { n, of, change }. `first`: before what was asked for earlier. */
export function filmFor(scene, { hear = null, first = false } = {}) {
  const key = JSON.stringify(scene), had = kept.get(key);
  if (had) { kept.delete(key); kept.set(key, had); return Promise.resolve(had); }
  let job = wanted.get(key);
  if (!job) {
    job = { askers: 0, hears: new Set() }; wanted.set(key, job);
    const { id, answer } = ask({ what: 'film', scene, first }, (round) => { for (const f of job.hears) f(round); });
    job.id = id;
    job.film = answer.then((bare) => {
      const film = { scene, ...bare }; wanted.delete(key); kept.set(key, film);
      let much = 0; for (const f of kept.values()) much += f.blown.byteLength;
      while (much > ROOM && kept.size > 1) { const [oldest, f] = kept.entries().next().value; much -= f.blown.byteLength; kept.delete(oldest); }
      return film;
    });
  } else if (first) send({ raise: job.id });
  job.askers++; if (hear) job.hears.add(hear);
  return job.film;
}
/** One of those who asked for this film does not want it any more. When nobody does, its solve is given up. */
export function letGo(scene) {
  const key = JSON.stringify(scene), job = wanted.get(key);
  if (!job || --job.askers > 0) return;
  wanted.delete(key); open.delete(job.id); send({ drop: job.id });
}
/** The step `n` of a scene taken apart: every field that the engine has between its rules (solve.js, anatomyOf). */
export const anatomy = (scene, n) => ask({ what: 'step', scene, n, first: true }).answer;
/** The program run backward from the step `n` (solve.js, backwardOf), without viscosity and friction where `bare`. */
export const backward = (scene, n, bare = false) => ask({ what: 'back', scene, n, bare }).answer;

// ---- reading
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
/** The flow of a film at a place and a moment (seconds): `part` is 'blown', 'caught' or 'wind'. Tiles a second. */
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
/** The way a drop goes with the wind from the place [x, y] at the moment t, for `span` seconds (below 0: the way it came): [x, y, t] at about every `every` seconds. */
export function pathOf(film, x, y, t, span, { part = 'wind', every = film.T / film.N } = {}) {
  const n = Math.max(1, Math.round(Math.abs(span) / every)), h = span / n, out = [[x, y, t]], a = [0, 0], b = [0, 0], top = 0.5 * film.h - 1e-4;
  for (let i = 0; i < n; i++) {
    flowAt(film, part, x, y, t, a); flowAt(film, part, x + 0.5 * h * a[0], y + 0.5 * h * a[1], t + 0.5 * h, b);
    x += h * b[0]; y = Math.max(-top, Math.min(top, y + h * b[1])); t += h; out.push([x, y, t]);
  }
  return out;
}
