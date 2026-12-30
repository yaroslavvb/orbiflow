// Time + Color, the tc of a link. An assignment has n inks and m ticks of the
// clock and says what each generator does to them: a shift `col` of the inks, an
// offset in `time`, and in `rev` whether it reverses time.
import { action, verify } from './time-color/actions.js';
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

// What a motion that does this to the inks and the clock does to a copy, as the four numbers of copies.js.
export function copyOf({ n, m }, { shift, time, reverse }, hand) {
  return [shift / n, (reverse ? time : -time) / m, reverse ? -1 : 1, hand];
}

// Take an assignment, or the token of one, that agrees with every relation of the group.
export function assign(scene, input = '') {
  const { n = 1, m = 1, ...a } = typeof input === 'string' ? decode(input) : input;
  const { length: k } = scene.generators;
  if (!integer(n, 1, 8) || !integer(m, 1, 12)) throw Error('Choose 1–8 colors and 1–12 time divisions.');
  if (!k && (n > 1 || m > 1)) throw Error('This surface has no motion to color.');
  if ([a.col, a.time].some((v) => v && v.length !== k))
    throw Error(
      'This link uses a different generator list. ' +
        `Open Time + Color to choose assignments for the ${k} current generators.`,
    );
  const rev = column(a.rev, k, 2, 'direction');
  const tc = { n, m, col: column(a.col, k, n, 'color'), time: column(a.time, k, m, 'time'), rev };
  const act = action(tc);
  verify(scene, act);
  const shifts = scene.walls.map(({ word, what }) => copyOf(tc, act(word), what.flip ? -1 : 1));
  return { ...tc, token: encode(tc), shifts };
}
