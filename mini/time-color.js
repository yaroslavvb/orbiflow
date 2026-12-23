// Time + Color, the tc of a link. An assignment has n inks and m ticks of the
// clock and says what each generator does to them: a shift `col` of the inks, an
// offset in `time`, and in `rev` whether it reverses time. The link keeps the
// chosen generating set, the renderer the standard one.
import { wallActions } from './copies.js';
import { action, columnsOf, verify } from './time-color/actions.js';
import { fill, rowsOf } from './time-color/offsets.js';
import { decode, encode } from './time-color/token.js';

// The sheet edits an assignment with these.
export { editors, openSizes } from './time-color/edits.js';

const integer = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
// An integer pins that generator. Null asks for a value that fits the others.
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
  const act = action(tc);
  return { set, n: tc.n, m: tc.m, ...columnsOf(gens.map((g) => act(g.word))) };
}

// In a reversing word the signs of later time offsets depend on earlier
// letters, so timing uses signed relations. Color always uses ordinary ones.
export function assign(scene, input = '') {
  const linked = typeof input === 'string';
  const a = linked ? decode(input) : input;
  if (a?.constructor !== Object) throw Error('Invalid Time + Color assignment.');
  const { n = 1, m = 1, set = 0 } = a;
  const { group } = scene;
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
  const act = action({ n, m, col, time, rev });
  verify(basis, act);

  // What it does in the standard set, and at each wall.
  const tc = { set, n, m, ...columnsOf(basis.standard.map(act)) };
  const walls = group.wallWords.map(action(tc));
  return { ...tc, token: encode({ ...tc, col, time, rev }), shifts: wallActions(scene, { ...tc, walls }) };
}
