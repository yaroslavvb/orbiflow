// surface-maker.js: the page's side of the worker that makes the drawings of a surface.
//
// There are some 180 of them (surface-shapes.js). Many are given by an equation, and take from 50 to 500 ms to make on a laptop, and three times that on a phone; the board of the torus alone shows twenty. Made on the
// page they would hold up every press and every picture. So a worker makes them, and the page has neither their equations nor the makers in its own program: only the worker's, as a text.
//
//   have(id)            the drawing as the stage takes it (surface-mesh.js, madeOf), or null where it is not made yet
//   want(id)            it is needed now: it is made before anything else, first coarse (its small picture is drawn from that) and then fine. onMade(id, fine) says so each time
//   failed(id)          it cannot be made
//   ahead(ids)          they may be needed next: the worker makes them once nothing else is asked for
//   picture(ask, then)  its small picture, { id, px, inks, cords, of }: then(bytes) once it is there. of: who asks, the 'key', whose picture is the first of all, the 'board' or the 'card'
//   rest(of)            what it asked for and has not been begun is not needed any more, and of the board what is made ahead
//
// Where a browser has no worker, or it falls over, the same program runs on the page itself, and every answer is there at once.

import { SURFACE_WORKER_SOURCE } from './surface-worker-data.js';
import { madeOf } from './surface-mesh.js';
import { TORUS } from './torus-shape.js';

const FIRST = 0, FINE = 1, FACE = 2, PICTURE = 3, AHEAD = 4;

function startWorker(source) {
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try { return Object.assign(new Worker(url), { url }); } catch { URL.revokeObjectURL(url); return null; }
}
/** The worker's program on the page itself: (ask) -> answer. */
function onPage(source) {
  let said = null;
  const own = { postMessage: (d) => { said = d; } };
  new Function('self', source)(own);
  return (ask) => { own.onmessage({ data: ask }); return said; };
}

/** onMade(id, fine): a drawing has come, or a finer mesh of it. source, start: for the tests. answer: a maker of their own, on the page. */
export function createMaker({ onMade = () => {}, source = SURFACE_WORKER_SOURCE, start = startWorker, answer = null } = {}) {
  const made = new Map([['torus', null]]), failed = new Set(), jobs = [];
  let worker = null, busy = null, here = answer;

  function done(job, { it = null, error = '' } = {}) {
    if (job.want === 'picture') { if (it) job.then(it); return; }
    if (!it) { failed.add(job.id); if (error && typeof console !== 'undefined') console.warn(`surface-maker: ${job.id}: ${error}`); return; }
    if (made.get(job.id)?.fine) return;
    made.set(job.id, it);
    onMade(job.id, it.fine);
  }
  const askOf = ({ want, id, coarse, px, inks, cords }) => ({ want, id, coarse, px, inks, cords });
  const answerHere = (job) => { here ??= onPage(source); let said; try { said = here(askOf(job)); } catch (e) { said = { it: null, error: String(e) }; } done(job, said); };
  function fell() {
    worker?.terminate?.(); worker = null; here ??= onPage(source);
    const job = busy; busy = null;
    if (job) answerHere(job);
    next();
  }
  /** The worker, or this page in its place. */
  function begin() {
    if (here || worker) return;
    worker = start(source);
    if (!worker) { here = onPage(source); return; }
    worker.onmessage = ({ data }) => { if (worker?.url) { URL.revokeObjectURL(worker.url); worker.url = ''; } const was = busy; busy = null; if (was) done(was, data); next(); };
    worker.onerror = (e) => { e?.preventDefault?.(); fell(); };
  }
  function next() {
    while (!busy && jobs.length) {
      let i = 0;
      for (let k = 1; k < jobs.length; k++) if (jobs[k].turn < jobs[i].turn) i = k;
      const [job] = jobs.splice(i, 1);
      if (job.want === 'mesh' && (failed.has(job.id) || made.get(job.id)?.fine)) continue;
      begin();
      if (here) { answerHere(job); continue; }
      busy = job;
      try { worker.postMessage(askOf(job)); } catch { fell(); }
    }
  }
  const has = (id, coarse) => busy?.id === id && busy.want === 'mesh' && busy.coarse === coarse;
  /** The mesh of `id`, at this turn: it moves up where it waits already. */
  function mesh(id, coarse, turn) {
    if (has(id, coarse)) return;
    const waits = jobs.find((j) => j.want === 'mesh' && j.id === id && j.coarse === coarse);
    if (waits) waits.turn = Math.min(waits.turn, turn); else jobs.push({ want: 'mesh', id, coarse, turn });
  }

  const have = (id) => { if (id === 'torus' && !made.get(id)) made.set(id, madeOf(TORUS)); return made.get(id) || null; };
  function want(id) {
    if (!id || failed.has(id) || have(id)?.fine) return;
    if (!made.get(id)) mesh(id, true, FIRST);
    mesh(id, false, FINE);
    next();
  }
  return {
    have, want, failed: (id) => failed.has(id),
    ahead: (ids) => { begin(); if (here) return; for (const id of ids) if (!failed.has(id) && !have(id)?.fine) mesh(id, false, AHEAD); next(); },
    picture: (ask, then) => { jobs.push({ ...ask, want: 'picture', turn: ask.of === 'key' ? FACE : PICTURE, then }); next(); },
    rest: (of) => { for (let i = jobs.length; i--;) if (jobs[i].want === 'picture' ? jobs[i].of === of : of === 'board' && jobs[i].turn === AHEAD) jobs.splice(i, 1); },
    state: () => ({ worker: !!worker, here: !!here, waiting: jobs.length + (busy ? 1 : 0), made: [...made].filter(([, m]) => m).map(([id, m]) => (m.fine ? id : id + '~')), failed: [...failed] }),
  };
}
