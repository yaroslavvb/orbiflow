// A Time + Color assignment. Each generator acts on a palette and a clock.
// The link keeps the chosen generating set, the renderer the standard one.
import { wallActions } from './geometry.js';
import { range } from './math.js';
import { action, columnsOf, imagesOf, verify } from './solver/actions.js';
import { fill, rowsOf } from './solver/offsets.js';

// A link spells an assignment in parts. In g1_p4.1032.0213.2310_t2.r1.1.0 the
// second generating set permutes four inks and shifts a clock of two ticks,
// and r reverses it. A part c4.1.2.3 has cyclic shifts. The number of colors
// or ticks stays in the link even when every shift is zero.
const encode = ({ set, n, m, col, perms, time, rev }) =>
  [
    set && `g${set}`,
    n > 1 && (perms ? `p${n}.` + perms.map((p) => p.join('')).join('.') : `c${n}.` + col.join('.')),
    m > 1 && `t${m}.` + time.map((v, i) => (rev[i] ? 'r' + v : v)).join('.'),
  ]
    .filter(Boolean)
    .join('_');

const fields = {
  g: (set) => ({ set }),
  c: (n, col) => ({ n, col: col.map(Number) }),
  p: (n, perms) => ({ n, generic: true, perms: perms.map((p) => Array.from(p, Number)) }),
  t: (m, time) => ({
    m,
    time: time.map((v) => Number(v.replace('r', ''))),
    rev: time.map((v) => Number(v[0] === 'r')),
  }),
};
function decode(link) {
  const a = {};
  for (const [head, ...list] of link.split('_').map((part) => part.split('.')))
    Object.assign(a, fields[head[0]]?.(Number(head.slice(1)), list));
  // Every assignment has one spelling, so a part that was not read shows up.
  if (encode(a) !== link) throw Error('Invalid Time + Color link.');
  return a;
}

const integer = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
function entries(values, k, name, missing, valid) {
  if (!Array.isArray(values) || values.length !== k) throw Error(missing);
  return Array.from(values, (v, i) => {
    if (!valid(v)) throw Error(`Invalid ${name} at generator ${i + 1}.`);
    return v;
  });
}
function permutations(values, k, n) {
  const valid = (p) => Array.isArray(p) && p.length === n && range(n).every((ink) => p.includes(ink));
  return entries(n > 1 && values, k, 'permutation', 'Expected one permutation per generator.', valid);
}
// An integer pins that generator. Null asks the solver to fill its value.
function column(values, k, modulus, name, rows) {
  if (values == null) return Array(k).fill(0);
  const valid = (v) => integer(v, 0, modulus - 1) || (rows && v === null);
  const pins = entries(values, k, name, `Expected ${k} ${name} entries, one per generator.`, valid);
  const solved = pins.includes(null) ? fill(rows, pins, modulus) : pins;
  if (!solved)
    throw Error(`No solution for these ${name} offsets. Release a constraint or change the count.`);
  return solved;
}

// A change of basis is a change of coordinates for both halves of the
// assignment. Read from the accepted standard images, never a stale draft.
export function inBasis(tc, gens, set) {
  const act = action(tc, imagesOf(tc));
  return { set, n: tc.n, m: tc.m, ...columnsOf(gens.map((g) => act(g.word))) };
}

// In a reversing word the signs of later time offsets depend on earlier
// letters, so timing uses signed relations. Color always uses ordinary ones.
export function solve(scene, input = '') {
  const linked = typeof input === 'string',
    a = linked ? decode(input) : input;
  if (a?.constructor !== Object || (a.generic === true ? a.col != null : a.perms != null || a.generic))
    throw Error('Choose either colour shifts or permutations.');
  const { n = 1, m = 1, set = 0 } = a,
    { group } = scene;
  if (!integer(n, 1, 8) || !integer(m, 1, 12)) throw Error('Choose 1–8 colours and 1–12 time divisions.');
  const basis = set === 0 ? group.basis : group.sets.find((_, i) => i === set);
  const k = basis?.gens.length;
  if (!basis || (!k && (n > 1 || m > 1))) throw Error('This generator set is unavailable.');
  if (linked && [a.col, a.time, a.perms].some((v) => v && v.length !== k))
    throw Error(
      'This link uses a different generator list. ' +
        `Open Time + Color to choose assignments for the ${k} current generators.`,
    );
  const rev = column(a.rev, k, 2, 'direction');
  if (m === 1 && rev.some(Boolean)) throw Error('Reversing time needs at least two time divisions.');
  const colors = a.generic
    ? { perms: permutations(a.perms, k, n) }
    : { col: column(a.col, k, n, 'colour', rowsOf(basis)) };
  const time = column(a.time, k, m, 'time', rowsOf(basis, rev));
  const images = imagesOf({ n, ...colors, time, rev });
  const act = action({ n, m }, images);
  verify(basis, act);

  const standard = basis.standard.map(act);
  const tc = { set, n, m, ...columnsOf(standard) };
  const walls = group.wallWords.map(action(tc, standard)).map(({ p, t, r }) => ({
    color: p[0],
    time: t,
    reverse: r,
    ...(tc.generic && { perm: p }),
  }));
  return {
    ...tc,
    token: encode({ ...tc, ...columnsOf(images) }),
    walls,
    shifts: wallActions(scene, walls, n, m),
  };
}
