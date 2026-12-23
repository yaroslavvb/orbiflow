// worker.js — solves films away from the page's own thread.
import { filmmaker } from './solver.js';
const make = filmmaker();
self.onmessage = ({ data: { id, jets, choice } }) => { const film = make(jets, choice); self.postMessage({ id, film }, [film.table.buffer]); };
