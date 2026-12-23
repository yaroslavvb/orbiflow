// What a word of generators does to the inks and the clock. A generator shifts n inks
// and moves a clock of m ticks, (ink, tick) → (ink + shift, time ± tick). One that
// reverses time negates every later offset. Links and controls hold an assignment in
// columns, with an entry for each generator.
import { mod } from '../math.js';
import { evaluator } from '../words.js';

export function action({ n, m, col, time, rev }) {
  const actions = {
    one: { shift: 0, time: 0, reverse: 0 },
    times: (a, b) => ({
      shift: mod(a.shift + b.shift, n),
      time: mod(a.time + (a.reverse ? -b.time : b.time), m),
      reverse: a.reverse ^ b.reverse,
    }),
    inverse: ({ shift, time, reverse }) => ({
      shift: mod(-shift, n),
      time: mod(reverse ? time : -time, m),
      reverse,
    }),
  };
  const generators = col.map((shift, i) => ({ shift, time: time[i], reverse: rev[i] }));
  return evaluator(actions, generators);
}
export const columnsOf = (actions) => ({
  col: actions.map((v) => v.shift),
  time: actions.map((v) => v.time),
  rev: actions.map((v) => v.reverse),
});

export function verify({ gens, relations }, act) {
  for (const word of relations) {
    const { shift, time, reverse } = act(word);
    const what = reverse ? 'time directions' : time ? 'time offsets' : shift && 'colors';
    if (!what) continue;
    const names = new Set(word.map((l) => gens[Math.abs(l) - 1].name));
    throw Error(`No solution. The ${what} disagree around a loop through ${[...names].join(', ')}.`);
  }
}
