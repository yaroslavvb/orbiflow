import { mod } from '../math.js';
import { evaluator } from '../words.js';

// A generator shifts n inks and moves a clock of m ticks,
// (ink, tick) → (c + ink, t ± tick). With r = 1 the clock runs backwards
// and negates every later offset.
const actions = (n, m) => ({
  one: { c: 0, t: 0, r: 0 },
  times: (a, b) => ({ c: mod(a.c + b.c, n), t: mod(a.t + (a.r ? -b.t : b.t), m), r: a.r ^ b.r }),
  inverse: ({ c, t, r }) => ({ c: mod(-c, n), t: mod(r ? t : -t, m), r }),
});
export const action = ({ n, m }, images) => evaluator(actions(n, m), images);

// Links and controls hold an assignment in columns, with an entry for each
// generator.
export const imagesOf = ({ col, time, rev }) => col.map((c, i) => ({ c, t: time[i], r: rev[i] }));
export const columnsOf = (images) => ({
  col: images.map((v) => v.c),
  time: images.map((v) => v.t),
  rev: images.map((v) => v.r),
});

export function verify({ gens, relations }, act) {
  for (const word of relations) {
    const { c, t, r } = act(word);
    const what = r ? 'time directions' : t ? 'time offsets' : c && 'colors';
    if (!what) continue;
    const names = new Set(word.map((l) => gens[Math.abs(l) - 1].name));
    throw Error(`No solution. The ${what} disagree around a loop through ${[...names].join(', ')}.`);
  }
}
