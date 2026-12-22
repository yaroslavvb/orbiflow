// worker.js — solves films away from the page's own thread.
import { makeFilm } from '../engine/vortex.js';
self.onmessage = ({ data: { id, jets, choice } }) => {
  const t0 = performance.now(), film = makeFilm(jets, choice);
  film.ms = performance.now() - t0;
  self.postMessage({ id, film }, [film.table.buffer]);
};
