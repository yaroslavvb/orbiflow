// worker.js — solves scenes away from the page's own thread (films.js asks).
import { solveScene, anatomyOf, backwardOf } from './solve.js';
const kept = {};
self.onmessage = ({ data: { key, scene, anatomy, back, n } }) => {
  if (anatomy) { self.postMessage({ anatomy, parts: back ? backwardOf(kept, scene, n, back.bare) : anatomyOf(kept, scene, n) }); return; }
  const run = solveScene(scene, (round) => self.postMessage({ key, round }));
  let r; do r = run.next(); while (!r.done);
  self.postMessage({ key, film: r.value }, [r.value.blown.buffer]);
};
