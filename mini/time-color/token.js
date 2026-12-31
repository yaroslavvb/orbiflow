// An assignment as a link spells it, in parts. In c4.2.0.2_t2.r1.1.0 three generators shift four
// inks and a clock of two ticks, and r reverses it.
// The number of colors or ticks stays in the link even when every shift is zero. After a w the entries are
// for the walls of the cell and not for generators.
export const encode = ({ n, m, col, time, rev, walls }) =>
  [
    walls && 'w',
    n > 1 && `c${n}.` + col.join('.'),
    m > 1 && `t${m}.` + time.map((v, i) => (rev[i] ? 'r' + v : v)).join('.'),
  ]
    .filter(Boolean)
    .join('_');

const parts = {
  w: () => ({ walls: true }),
  c: (n, col) => ({ n, col: col.map(Number) }),
  t: (m, time) => ({
    m,
    time: time.map((v) => Number(v.replace('r', ''))),
    rev: time.map((v) => Number(v[0] === 'r')),
  }),
};
export function decode(token) {
  if (/(^|_)[gp]\d/.test(token))
    throw Error('The colors and times of this link are only in the full Orbiflow.');
  const a = {};
  for (const [head, ...list] of token.split('_').map((part) => part.split('.')))
    Object.assign(a, parts[head[0]]?.(Number(head.slice(1)), list));
  // Every assignment has one spelling, so a part that was not read shows up.
  if (encode(a) !== token) throw Error('Invalid Time + Color link.');
  return a;
}
