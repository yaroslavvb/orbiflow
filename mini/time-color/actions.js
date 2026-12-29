// What a word of generators does to the inks and the clock. A generator shifts n inks
// and moves a clock of m ticks, (ink, tick) → (ink + shift, time ± tick). One that
// reverses time negates every later offset. An assignment has a column of entries for each
// of the three, with one for every generator.
import { mod, total } from '../math.js';

// How often each entry counts in a word. All of it is linear once reversals are fixed. The inverse of a
// reversal has the same offset.
export function rowOf(word, rev) {
  const row = rev.map(() => 0);
  let way = 1;
  for (const letter of word) {
    const i = Math.abs(letter) - 1;
    row[i] += rev[i] ? way : way * Math.sign(letter);
    if (rev[i]) way = -way;
  }
  return row;
}
export function action({ n, m, col, time, rev }) {
  const none = rev.map(() => 0);
  const add = (row, entries, size) => mod(total(row.map((v, i) => v * entries[i])), size);
  return (word) => ({
    shift: add(rowOf(word, none), col, n),
    time: add(rowOf(word, rev), time, m),
    reverse: add(rowOf(word, none), rev, 2),
  });
}
export function verify({ generators, relations }, act) {
  for (const word of relations) {
    const { shift, time, reverse } = act(word);
    const what = reverse ? 'time directions' : time ? 'time offsets' : shift && 'colors';
    if (!what) continue;
    const names = new Set(word.map((l) => generators[Math.abs(l) - 1].name.label));
    throw Error(`No solution. The ${what} disagree around a loop through ${[...names].join(', ')}.`);
  }
}
