// What a press on the sheet does to an assignment. An editor changes one half of it,
// the inks or the clock. The pressed entry stays, and the others move as little as
// they can. An edit without a solution throws, and then nothing has changed.
import { range } from '../math.js';
import { canShift, fill, nearest, openOffsets, redivide, rowsOf } from './offsets.js';

// The sizes of a palette or a clock in which some generator can shift.
export function openSizes(scene) {
  const rows = rowsOf(scene);
  return range(13).filter((n) => n > 1 && canShift(rows, scene.generators.length, n));
}

// The entries nearest to those before, with the one that was pressed kept.
function relink(what, rows, before, size, tell, i, value) {
  const after = nearest(rows, before, size, i, value);
  if (!after) throw Error(`No solution for this ${what.slice(0, -1)}.`);
  if (after.some((v, j) => j !== i && v !== before[j])) tell(`Linked ${what} updated.`);
  return after;
}
// Both halves offer the entries that fit a generator, and close a size in which
// none but zero fits any of them.
const offers = ({ generators: { length } }, rows, size) => ({
  entries: (i) => openOffsets(rows, length, size, i),
  closed: (n) => !canShift(rows, length, n),
});

function inks({ a, scene, size, tell }) {
  const rows = rowsOf(scene);
  return {
    ...offers(scene, rows, size),
    clear: () => ({ ...a, n: 1, col: null }),
    // Each shift stays the same part of the palette, or else the same number. Where those do not fit they all go.
    resize: (n) => ({ ...a, n, col: fill(rows, redivide(a.col, a.n, n) ?? a.col.map((v) => v % n), n) }),
    put: (value, i) => ({ ...a, n: size, col: relink('offsets', rows, a.col, size, tell, i, value) }),
  };
}

function clock({ a, scene, size, tell }) {
  const rows = rowsOf(scene, a.rev);
  const unsigned = rowsOf(scene);
  return {
    ...offers(scene, rows, size),
    clear: () => ({ ...a, m: 1, time: null, rev: null }),
    resize(m) {
      const time = redivide(a.time, a.m, m);
      if (!time) throw Error('No solution with these delays. Clear Time first.');
      return { ...a, m, time };
    },
    put: (value, i) => ({ ...a, m: size, time: relink('offsets', rows, a.time, size, tell, i, value) }),
    // Whether the group lets time turn round at a generator, and the turn itself.
    turns: (i) => openOffsets(unsigned, a.rev.length, 2, i).includes(1),
    turn(_, i) {
      const rev = relink('reversals', unsigned, a.rev, 2, tell, i, 1 - a.rev[i]);
      return { ...a, m: size, rev, time: relink('delays', rowsOf(scene, rev), a.time, size, tell) };
    },
  };
}

export const editors = { color: inks, time: clock };
