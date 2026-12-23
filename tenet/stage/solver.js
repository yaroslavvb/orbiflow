// solver.js — asks a worker for films. One at a time: while one is being solved only the newest wish is kept, so a
// dragged jet is followed as fast as the machine can and never queues up.
import { solve } from '../engine/vortex.js';

/** Solves a film and says how long it took. While a jet is dragged each draft begins with the last one, which is near it; every other film
 *  begins with nothing, so that the same jets always give the same film. A draft that was found so is where its finer film goes on. */
export function filmmaker() {
  let last = null, draft = null, of = '';
  return (jets, { near, ...choice }) => {
    const t0 = performance.now(), key = JSON.stringify([jets, choice.medium, choice.T, choice.loop, choice.stirs]);
    const film = solve(jets, { ...choice, near: near ? last : null, draft: of === key ? draft : null }), { end, ...rest } = film;
    if (choice.quick) { draft = !near && film.settled && !film.blur ? film : null; of = draft && key; }
    last = end;
    return { ...rest, ms: performance.now() - t0 };
  };
}

export function createSolver(makeWorker) {
  let worker = null, busy = null, next = null, count = 0;
  const make = filmmaker();
  try { worker = makeWorker?.(); } catch { worker = null; }
  const start = (job) => {
    busy = job;
    if (worker) worker.postMessage({ id: job.id, jets: job.jets, choice: job.choice });
    else setTimeout(() => done(make(job.jets, job.choice)), 0);
  };
  const done = (film) => {
    const job = busy;
    busy = null;
    if (next) { const n = next; next = null; start(n); }
    job.resolve(film);
  };
  if (worker) {
    worker.onmessage = ({ data }) => { if (busy?.id === data.id) done(data.film); };
    worker.onerror = () => { worker = null; if (busy) start(busy); }; // a page that may not start a worker solves by itself
  }
  return {
    /** A film of these jets, or null when a newer wish took its place. */
    film(jets, choice) {
      return new Promise((resolve) => {
        const job = { id: ++count, jets: jets.map(({ x, y, angle, time, speed, rounds, phase, blow }) => ({ x, y, angle, time, speed, rounds, phase, blow })), choice, resolve };
        if (!busy) return start(job);
        next?.resolve(null);
        next = job;
      });
    },
    get busy() { return !!busy; },
    stop() { worker?.terminate(); worker = null; busy = next = null; },
  };
}
