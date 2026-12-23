import { mod, range } from '../math.js';
import { evaluator } from '../words.js';

// A generator permutes n inks and moves a clock of m ticks,
// (ink, tick) → (p[ink], t ± tick). With r = 1 the clock runs backwards
// and negates every later offset.
const actions = (n, m) => ({
  one: { p: range(n), t: 0, r: 0 },
  times: (a, b) => ({ p: b.p.map((i) => a.p[i]), t: mod(a.t + (a.r ? -b.t : b.t), m), r: a.r ^ b.r }),
  inverse: ({ p, t, r }) => ({ p: p.map((_, i) => p.indexOf(i)), t: mod(r ? t : -t, m), r }),
});
export const action = ({ n, m }, images) => evaluator(actions(n, m), images);

// Links and controls hold an assignment in columns, with an entry for each
// generator. Palettes that only rotate need the shift, col, of each one.
const rotated = (n, shift) => range(n).map((ink) => (ink + shift) % n);
export const imagesOf = ({ n, col, perms, time, rev }) =>
  time.map((t, i) => ({ p: perms?.[i] ?? rotated(n, col[i]), t, r: rev[i] }));
export function columnsOf(images) {
  const perms = images.map((v) => v.p);
  const generic = perms.some((p) => String(p) !== String(rotated(p.length, p[0])));
  return {
    ...(generic ? { generic, perms } : { col: perms.map((p) => p[0]) }),
    time: images.map((v) => v.t),
    rev: images.map((v) => v.r),
  };
}

export function verify({ gens, relations }, act) {
  for (const word of relations) {
    const { p, t, r } = act(word);
    const what = r ? 'time directions' : t ? 'time offsets' : p.some((c, i) => c !== i) && 'colors';
    if (!what) continue;
    const names = new Set(word.map((l) => gens[Math.abs(l) - 1].name));
    throw Error(`No solution. The ${what} disagree around a loop through ${[...names].join(', ')}.`);
  }
}
