// Time + Color, the tc of a link. An assignment has n inks and m ticks of the
// clock and says what each generator does to them: a shift `col` of the inks, an
// offset in `time`, and in `rev` whether it reverses time. The link keeps the
// chosen generating set, the renderer the standard one.
import { crossing } from './copies.js';
import { action, columnsOf, verify } from './time-color/actions.js';
import { decode, encode } from './time-color/token.js';

// The sheet edits an assignment with these.
export { editors, openSizes } from './time-color/edits.js';

const integer = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
// An entry for each of k generators, or zeros.
function column(values, k, modulus, name) {
  const wrong = values?.findIndex((v) => !integer(v, 0, modulus - 1));
  if (wrong >= 0) throw Error(`Invalid ${name} at generator ${wrong + 1}.`);
  return values ?? Array(k).fill(0);
}

// A change of basis is a change of coordinates for both halves of the
// assignment. Read from the accepted standard images, never a stale draft.
export function inBasis(tc, gens, set) {
  const act = action(tc);
  return { set, n: tc.n, m: tc.m, ...columnsOf(gens.map((g) => act(g.word))) };
}

// Take an assignment, or the token of one, that agrees with every relation of the group.
export function assign(scene, input = '') {
  const { n = 1, m = 1, set = 0, ...a } = typeof input === 'string' ? decode(input) : input;
  const { group } = scene;
  if (!integer(n, 1, 8) || !integer(m, 1, 12)) throw Error('Choose 1–8 colors and 1–12 time divisions.');
  const basis = set === 0 ? group.basis : group.sets[set];
  const k = basis?.gens.length;
  if (!basis || (!k && (n > 1 || m > 1))) throw Error('This generator set is unavailable.');
  if ([a.col, a.time].some((v) => v && v.length !== k))
    throw Error(
      'This link uses a different generator list. ' +
        `Open Time + Color to choose assignments for the ${k} current generators.`,
    );
  const rev = column(a.rev, k, 2, 'direction');
  const col = column(a.col, k, n, 'color');
  const time = column(a.time, k, m, 'time');
  const act = action({ n, m, col, time, rev });
  verify(basis, act);

  // What it does in the standard set, and at each wall.
  const tc = { set, n, m, ...columnsOf(basis.standard.map(act)) };
  const standard = action(tc);
  const shifts = scene.walls.map((wall, i) => crossing(wall, standard(group.wallWords[i]), tc));
  return { ...tc, token: encode({ set, n, m, col, time, rev }), shifts };
}
