// The seventeen flat groups, with cells of area 2. Each gives its generating
// motions, an observer off every axis so that no stabilizer hides a side, the
// opening view and the named points.
import { I3, TAU, compose, flip, mul, rotation, spaces } from '../math.js';
import { marker, triangular } from './cell.js';

const E = spaces.E;
const at = (x, y) => [x, y, 1];
const shift = (x, y) => E.lift(at(x, y));
const turn = (p, n = 2) => E.rotate(p, TAU / n);
// Mirrors along the lines of constant y and of constant x.
const level = (y) => E.reflect([0, 1, -y]);
const upright = (x) => E.reflect([1, 0, -x]);
const glide = (x, y) => mul(shift(x, 0), level(y));
const mark = marker(E);
// The plane of squares with their diagonals has a mirror at every half step. Some of
// these surfaces have a cut along every other one.
const half = (side) => [[at(0, 0), at(side, 0), at(side, side)]];
const square = (side) => [[at(0, side), at(0, 0), at(side, 0), at(side, side)]];

// A turn of order above two fixes the shape of the lattice. The cell of a
// kaleidoscope is a triangle of area 2. For the turns alone it is a triangle
// of area 1 with its mirror image. The observer is given in units of w and y.
function triangle(orders, area, [u, v], parts = (...abc) => triangular(E, abc, orders, area === 2)) {
  const right = orders[2] === 2;
  const slope = orders[0] === 4 ? 1 : Math.sqrt(3);
  const w = Math.sqrt((right ? 2 : 1) * area * slope);
  const y = w / slope;
  return {
    center: at(u * w, v * y),
    opening: shift(w / 2, y / (orders[0] === 6 ? 3 : 2)),
    ...parts(at(0, 0), at(w, y), right ? at(w, 0) : at(0, 2 * y)),
  };
}

// Nothing fixes the shape of the others. They stand on whole coordinates or on a
// square. A hair on one side of the square puts its two directions in order.
const wide = 1.41421;
const high = 2 / wide;
const groups = {
  o: {
    center: at(0.137 * wide, 0.289 * high),
    steps: [shift(wide, 0), shift(0, high)],
    opening: I3,
    features: [mark('free', at(0, 0))],
    tile: half(wide / 2),
  },
  2222: {
    center: at(0.542, 0.286),
    steps: [shift(2, 0), shift(0, 2), turn(at(1, 0))],
    tile: square(0.5),
    features: [at(0, 0), at(1, 0), at(1, 1), at(0, 1)].map((p) => mark('cone', p, 2)),
  },
  '**': {
    center: at(0.274, 0.578),
    steps: [level(0), level(1), shift(2, 0)],
    opening: shift(1, 0.5),
    features: [mark('mirror', at(0, 0)), mark('mirror', at(0, 1))],
  },
  '*x': {
    center: at(0.563, 0.578),
    steps: [level(0), glide(1, 1)],
    features: [mark('mirror', at(0, 0)), mark('cross', at(0, 1))],
  },
  xx: {
    center: at(0.274, 0.578),
    steps: [glide(1, 0), shift(0, 2)],
    opening: shift(1, 0.5),
    features: [mark('cross', at(1, 0)), mark('cross', at(1, 1))],
  },
  '22*': {
    center: at(0.542, 0.572),
    steps: [level(0), turn(at(0, 1)), shift(2, 0)],
    features: [mark('cone', at(0, 1), 2), mark('cone', at(1, 1), 2), mark('mirror', at(0, 0))],
  },
  '22x': {
    center: at(0.542, 0.572),
    steps: [turn(at(0, 0)), glide(1, 1), shift(2, 0)],
    features: [mark('cone', at(0, 0), 2), mark('cone', at(1, 0), 2), mark('cross', at(0, 1))],
  },
  '2*22': {
    center: at(-0.612, 1.064),
    steps: [level(0), upright(0), turn(at(-1, 1))],
    tile: square(0.5),
    features: [mark('cone', at(1, 1), 2), mark('corner', at(0, 0), 2), mark('corner', at(2, 0), 2)],
  },
  '*2222': {
    center: at(0.542 * wide, 0.286 * high),
    steps: [level(0), level(high), upright(0), upright(wide)],
    opening: shift(Math.SQRT1_2, Math.SQRT1_2),
    tile: square(high / 2),
    features: [at(0, 0), at(wide, 0), at(wide, high), at(0, high)].map((p) => mark('corner', p, 2)),
  },
  '*632': triangle([6, 3, 2], 2, [0.563, 0.867]),
  632: triangle([6, 3, 2], 1, [0.563, 0.867]),
  '*442': triangle([4, 4, 2], 2, [0.386, 0.742]),
  442: triangle([4, 4, 2], 1, [0.386, 0.742]),
  '*333': triangle([3, 3, 3], 2, [0.563, 0.867]),
  333: triangle([3, 3, 3], 1, [0.685, 0.429]),
  '4*2': triangle([4, 4, 2], 2, [0.542, 0.286], (a, b, c) => ({
    steps: [turn(a, 4), E.mirror(c, E.mix(a, b, 0.5))],
    features: [mark('cone', a, 4), mark('corner', c, 2)],
    tile: [[a, c, E.mix(a, b, 0.5)]],
  })),
  '3*3': triangle([3, 3, 3], 2, [0.685, 0.429], (a, b, c) => ({
    steps: [level(0), E.mirror(a, E.mix(b, c, 0.5)), turn(b, 3)],
    features: [mark('cone', b, 3), mark('corner', a, 3)],
    tile: [[a, at(b[0], 0), b]],
  })),
};

// A saved view is a translation and an angle.
function savedView([x, y, a, ...rest], turned) {
  if ([x, y, a].every(Number.isFinite))
    return E.inverse(compose(shift(x, y), rotation(a), flip(1, turned && !rest.length ? -1 : 1)));
}
function viewOf(pose) {
  const m = E.inverse(pose);
  return { numbers: [m[2], m[5], Math.atan2(m[3], m[0])], turned: E.hand(m) < 0 };
}

export function wallpaper({ sig }) {
  // 236 and *263 are other spellings of 632 and *632.
  const key = sig.replace(/\d+/g, (run) => [...run].sort().reverse().join(''));
  return { opening: shift(0.5, 0.5), tile: half(0.5), ...groups[key], savedView, viewOf };
}
