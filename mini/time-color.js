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

// On many surfaces that somebody types the full app lists other generators, but its cell has the same walls. So a
// link from one app to the other tells what each wall does, one after another round the cell.
const ring = ({ walls }) => walls.toSorted((a, b) => a.azimuth - b.azimuth);
export function byWalls(scene, { act, ...tc }) {
  const acts = ring(scene).map(({ word }) => act(word));
  const [col, time, rev] = ['shift', 'time', 'reverse'].map((key) => acts.map((a) => a[key]));
  return encode({ ...tc, col, time, rev, walls: true });
}

// Take an assignment, or the token of one, that agrees with every relation of the group.
export function assign(scene, input = '') {
  const { n = 1, m = 1, walls, ...a } = typeof input === 'string' ? decode(input) : input;
  const { length: k } = scene.generators;
  const places = walls && scene.generators.map((g) => ring(scene).indexOf(scene.walls[g.wall]));
  if (walls) for (const key in a) a[key] = places.map((i) => a[key][i]);
  if (!integer(n, 1, 8) || !integer(m, 1, 12)) throw Error('Choose 1–8 colors and 1–12 time divisions.');
  if (!k && (n > 1 || m > 1)) throw Error('This surface has no motion to color.');
  if ([a.col, a.time].some((v) => v && v.length !== k))
    throw Error('This link uses a different generator list. Open Time + Color to choose again.');
  const rev = column(a.rev, k, 2, 'direction');
  const tc = { n, m, col: column(a.col, k, n, 'color'), time: column(a.time, k, m, 'time'), rev };
  const act = action(tc);
  verify(scene, act);
  const shifts = scene.walls.map(({ word, what }) => copyOf(tc, act(word), what.flip ? -1 : 1));
  return { ...tc, act, token: encode(tc), shifts };
}
