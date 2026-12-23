// A Time + Color assignment. Each generator acts on a palette and a clock.
// The link keeps the chosen generating set, the renderer the standard one.
import { wallActions } from './fold.js';
import { action, columnsOf, imagesOf, verify } from './time-color/actions.js';
import { fill, rowsOf } from './time-color/offsets.js';

// A link spells an assignment in parts. In g1_c4.2.0.2_t2.r1.1.0 the second
// generating set shifts four inks and a clock of two ticks, and r reverses it.
// The number of colors or ticks stays in the link even when every shift is
// zero.
const encode = ({ set, n, m, col, time, rev }) =>
  [
    set && `g${set}`,
    n > 1 && `c${n}.` + col.join('.'),
    m > 1 && `t${m}.` + time.map((v, i) => (rev[i] ? 'r' + v : v)).join('.'),
  ]
    .filter(Boolean)
    .join('_');

const fields = {
  g: (set) => ({ set }),
  c: (n, col) => ({ n, col: col.map(Number) }),
  t: (m, time) => ({
    m,
    time: time.map((v) => Number(v.replace('r', ''))),
    rev: time.map((v) => Number(v[0] === 'r')),
  }),
};
function decode(link) {
  if (/(^|_)p/.test(link))
    throw Error('Permutations of the colors are available in the full Orbiflow viewer.');
  const a = {};
  for (const [head, ...list] of link.split('_').map((part) => part.split('.')))
    Object.assign(a, fields[head[0]]?.(Number(head.slice(1)), list));
  // Every assignment has one spelling, so a part that was not read shows up.
  if (encode(a) !== link) throw Error('Invalid Time + Color link.');
  return a;
}

const integer = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
// An integer pins that generator. Null asks the solver to fill its value.
function column(values, k, modulus, name, rows) {
  if (values == null) return Array(k).fill(0);
  if (!Array.isArray(values) || values.length !== k)
    throw Error(`Expected ${k} ${name} entries, one per generator.`);
  const wrong = values.findIndex((v) => !(integer(v, 0, modulus - 1) || (rows && v === null)));
  if (wrong >= 0) throw Error(`Invalid ${name} at generator ${wrong + 1}.`);
  const solved = values.includes(null) ? fill(rows, values, modulus) : values;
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
  if (a?.constructor !== Object) throw Error('Invalid Time + Color assignment.');
  const { n = 1, m = 1, set = 0 } = a,
    { group } = scene;
  if (!integer(n, 1, 8) || !integer(m, 1, 12)) throw Error('Choose 1–8 colours and 1–12 time divisions.');
  const basis = set === 0 ? group.basis : group.sets.find((_, i) => i === set);
  const k = basis?.gens.length;
  if (!basis || (!k && (n > 1 || m > 1))) throw Error('This generator set is unavailable.');
  if (linked && [a.col, a.time].some((v) => v && v.length !== k))
    throw Error(
      'This link uses a different generator list. ' +
        `Open Time + Color to choose assignments for the ${k} current generators.`,
    );
  const rev = column(a.rev, k, 2, 'direction');
  if (m === 1 && rev.some(Boolean)) throw Error('Reversing time needs at least two time divisions.');
  const col = column(a.col, k, n, 'colour', rowsOf(basis));
  const time = column(a.time, k, m, 'time', rowsOf(basis, rev));
  const act = action({ n, m }, imagesOf({ col, time, rev }));
  verify(basis, act);

  const standard = basis.standard.map(act);
  const tc = { set, n, m, ...columnsOf(standard) };
  const walls = group.wallWords
    .map(action(tc, standard))
    .map(({ c, t, r }) => ({ shift: c, time: t, reverse: r }));
  return {
    ...tc,
    token: encode({ ...tc, col, time, rev }),
    walls,
    shifts: wallActions(scene, { ...tc, walls }),
  };
}
