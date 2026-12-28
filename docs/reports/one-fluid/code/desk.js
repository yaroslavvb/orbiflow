// desk.js — works out what the figures ask for (films.js): the film of a scene, a step of it taken apart, the program run backward. It stands in a worker, or in the page itself where a page may have none.
//
// It works in short turns, so it can hear between them. What a reader has just pressed for goes before what was asked for ahead of him, and what nobody wants any more is dropped.
import { solved, filmOf, anatomyOf, backwardOf } from './solve.js';

/** How long a turn is (milliseconds), and how many solved scenes are kept for the next question about them. */
const TURN = 12, KEPT = 3;

/** `tell(answer, transfer)`: hears { id, round } after each round of a film's solve, and { id, film } or { id, parts } at its end. Gives the ear for { id, what, scene, n, bare, first }, or { drop: id }, or { raise: id }. */
export function createDesk(tell) {
  let tasks = [], going = false;
  const kept = new Map(), busy = new Set();                          // (by scene: what is solved, and what is being solved now)
  function* solutionOf(scene, told) {
    const key = JSON.stringify(scene);
    while (busy.has(key)) yield 'wait';                              // (another question has it solved just now)
    if (!kept.has(key)) {
      busy.add(key);
      try { kept.set(key, yield* solved(scene, told)); } finally { busy.delete(key); }
      if (kept.size > KEPT) kept.delete(kept.keys().next().value);
    }
    const one = kept.get(key); kept.delete(key); kept.set(key, one);
    return one;
  }
  const WORK = {
    *film({ id, scene }) { const film = filmOf(yield* solutionOf(scene, (round) => tell({ id, round })), scene); tell({ id, film }, [film.blown.buffer]); },
    *step({ id, scene, n }) { tell({ id, parts: anatomyOf(yield* solutionOf(scene), scene, n) }); },
    *back({ id, scene, n, bare }) { tell({ id, parts: yield* backwardOf(yield* solutionOf(scene), scene, n, bare) }); },
  };
  function turn() {
    going = false;
    for (const until = performance.now() + TURN; tasks.length && performance.now() < until;) {
      const task = tasks[0], { done, value } = task.work.next();
      if (done) tasks.shift(); else if (value === 'wait') tasks.push(tasks.shift());
    }
    go();
  }
  function go() { if (!going && tasks.length) { going = true; setTimeout(turn, 0); } }
  return (asked) => {
    const { id, drop, raise, what, first } = asked, i = tasks.findIndex((t) => t.id === (drop ?? raise));
    if (drop !== undefined) { if (i >= 0) tasks.splice(i, 1)[0].work.return(); return; }
    if (raise !== undefined) { if (i > 0) tasks.unshift(...tasks.splice(i, 1)); return; }
    const task = { id, work: WORK[what](asked) };
    if (first) tasks.unshift(task); else tasks.push(task);
    go();
  };
}
