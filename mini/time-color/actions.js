// What a word of generators does to the inks and the clock. A generator shifts n inks
// and moves a clock of m ticks, (ink, tick) → (ink + shift, time ± tick). One that
// reverses time negates every later offset. An assignment has a column of entries for each
// of the three, with one for every generator.
import { mod } from '../math.js';

export function action({ n, m, col, time, rev }) {
  // What another letter adds. The inverse of a reversal has the same offset.
  function add(done, letter) {
    const i = Math.abs(letter) - 1;
    const sign = Math.sign(letter);
    const offset = rev[i] ? time[i] : sign * time[i];
    return {
      shift: mod(done.shift + sign * col[i], n),
      time: mod(done.time + (done.reverse ? -offset : offset), m),
      reverse: done.reverse ^ rev[i],
    };
  }
  return (word) => word.reduce(add, { shift: 0, time: 0, reverse: 0 });
}
export function verify({ generators, relations }, act) {
  for (const word of relations) {
    const { shift, time, reverse } = act(word);
    const what = reverse ? 'time directions' : time ? 'time offsets' : shift && 'colors';
    if (!what) continue;
    const names = new Set(word.map((l) => generators[Math.abs(l) - 1].name));
    throw Error(`No solution. The ${what} disagree around a loop through ${[...names].join(', ')}.`);
  }
}
