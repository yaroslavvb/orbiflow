// solver.js — asks a worker for films. One at a time: while one is being solved only the newest wish is kept (its draft, and
// then its whole film), so a dragged jet is followed as fast as the machine can and never queues up. A film that nobody wants any more is
// given up, for in the ideal fluid one can take seconds; but not the drafts of a drag, or none would ever be ready.
import { solve } from '../engine/vortex.js';

const PATIENCE = 250; // milliseconds that a newer wish waits for the film of an older one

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
  let worker = null, busy = null, waiting = [], count = 0, late = 0;
  const make = filmmaker();
  function hire() {
    try { worker = makeWorker?.() ?? null; } catch { worker = null; }
    if (!worker) return;
    worker.onmessage = ({ data }) => { if (busy?.id === data.id) done(data.film); };
    worker.onerror = () => { worker = null; if (busy) start(busy); }; // a page that may not start a worker solves by itself
  }
  const start = (job) => {
    busy = job;
    if (worker) worker.postMessage({ id: job.id, jets: job.jets, choice: job.choice });
    else setTimeout(() => done(make(job.jets, job.choice)), 0);
  };
  const done = (film) => {
    const job = busy;
    busy = null; clearTimeout(late); late = 0;
    if (waiting.length) start(waiting.shift());
    job.resolve(film);
  };
  /** A solve cannot be interrupted: its worker goes, and another one comes. */
  function giveUp() {
    late = 0;
    if (!worker || !waiting.some((one) => one.wish !== busy.wish)) return; // he has changed his mind back
    worker.terminate(); hire(); done(null);
  }
  hire();
  return {
    /** A film of these jets, or null when another wish took its place. `wish` is a name for what is wished for: a draft and the
     *  whole film after it have the same one. */
    film(jets, choice, wish) {
      return new Promise((resolve) => {
        const job = { id: ++count, wish, jets: jets.map(({ x, y, angle, time, speed, rounds, phase, blow }) => ({ x, y, angle, time, speed, rounds, phase, blow })), choice, resolve };
        if (!busy) return start(job);
        const stays = (one) => one.wish === wish && one.choice.quick !== choice.quick;
        for (const one of waiting) if (!stays(one)) one.resolve(null);
        waiting = waiting.filter(stays);
        if (busy.wish === wish && busy.choice.quick === choice.quick) { const { resolve: first } = busy; busy.resolve = (film) => { first(film); resolve(film); }; } // it is the one being solved
        else {
          if (choice.quick) waiting.unshift(job); else waiting.push(job);
          if (busy.wish !== wish && !busy.choice.near) late ||= setTimeout(giveUp, PATIENCE);
        }
      });
    },
    get busy() { return !!busy; },
  };
}
