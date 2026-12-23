// An assignment as a link spells it, in parts. In g1_c4.2.0.2_t2.r1.1.0 the second
// generating set shifts four inks and a clock of two ticks, and r reverses it.
// The number of colors or ticks stays in the link even when every shift is zero.
export const encode = ({ set, n, m, col, time, rev }) =>
  [
    set && `g${set}`,
    n > 1 && `c${n}.` + col.join('.'),
    m > 1 && `t${m}.` + time.map((v, i) => (rev[i] ? 'r' + v : v)).join('.'),
  ]
    .filter(Boolean)
    .join('_');

const parts = {
  g: (set) => ({ set }),
  c: (n, col) => ({ n, col: col.map(Number) }),
  t: (m, time) => ({
    m,
    time: time.map((v) => Number(v.replace('r', ''))),
    rev: time.map((v) => Number(v[0] === 'r')),
  }),
};
export function decode(token) {
  if (/(^|_)p/.test(token))
    throw Error('Permutations of the colors are available in the full Orbiflow viewer.');
  const a = {};
  for (const [head, ...list] of token.split('_').map((part) => part.split('.')))
    Object.assign(a, parts[head[0]]?.(Number(head.slice(1)), list));
  // Every assignment has one spelling, so a part that was not read shows up.
  if (encode(a) !== token) throw Error('Invalid Time + Color link.');
  return a;
}
