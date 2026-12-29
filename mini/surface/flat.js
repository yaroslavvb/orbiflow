// The flat groups: seventeen that fill the plane, with cells of area 2, and seven friezes. Each
// gives its generating motions, an observer off every axis so that no stabilizer hides a side,
// the opening view, the named points and, for the plane, after how much across and up the
// pattern repeats and which way its shortest slide takes the picture, in degrees.
import { I3, TAU, compose, flip, mul, rotation, spaces } from '../math.js';
import { column, mirrored } from './tiles.js';
import { featureIn, triangular } from './triangle.js';

const { E } = spaces;
const at = (x, y) => [x, y, 1];
const shift = (x, y) => E.lift(at(x, y));
const turn = (x, y) => E.turn(at(x, y));
// Mirrors along the lines of constant y and of constant x.
const level = (y) => E.reflect([0, 1, -y]);
const upright = (x) => E.reflect([1, 0, -x]);
const glide = (x, y) => mul(shift(x, 0), level(y));
const feature = featureIn(E);
// The plane of squares with their diagonals has a mirror at every half step. Some of
// these surfaces have a cut along every other one.
const half = (side) => mirrored(E, [at(0, 0), at(side, 0), at(side, side)]);
const square = (side) => mirrored(E, [at(0, side), at(0, 0), at(side, 0), at(side, side)]);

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
    repeat: [2 * w, 2 * slope * w],
    shortest: orders[0] === 4 ? 90 : 240,
    ...parts(at(0, 0), at(w, y), right ? at(w, 0) : at(0, 2 * y)),
  };
}

// Nothing fixes the shape of the others. They stand on whole coordinates or on a
// square. A hair on one side of the square puts its two directions in order. A row has the
// observer, the steps, the features, all of order two, and the view or tiles that are not usual.
const wide = 1.41421;
const high = 2 / wide;
const row = ([x, y], steps, features, more) => ({ center: at(x, y), steps, features, ...more });
const [free, mirror, cross] = ['free', 'mirror', 'cross'].map((kind) => (x, y) => feature(kind, at(x, y)));
const [cone, corner] = ['cone', 'corner'].map((kind) => (x, y) => feature(kind, at(x, y), 2));
const around = (kind, x, y) => [kind(0, 0), kind(x, 0), kind(x, y), kind(0, y)];
const between = { opening: shift(1, 0.5) };
const squares = { tiles: square(0.5) };
const oblong = [2 * wide, 2 * high];

// A frieze fills a strip two units high, with a period of two. An infinite order is an end of it,
// where it goes on for ever. We cut it there, at a rim. That is no motion of the group, but the
// fluid and the stones take it for a mirror. Quotient has columns, light and deep in turn.
const endless = { figure: 'strip', rims: [level(1), level(-1)], tiles: column(E, I3, 0.5) };
const strip = (y, steps, features, middle = 0.5) =>
  row([0.542, y], steps, features, { ...endless, opening: shift(middle, 0) });
// An end stands at its rim once for every unit of that, to blow from there. Its frame looks along
// the rim, with the strip to the left, and that of an upright mirror looks up.
const above = (x) => ({ kind: 'end', frame: turn(x / 2, 0.5) });
const below = (x) => ({ kind: 'end', frame: shift(x, -1) });
const beside = (x, y) => ({ kind: 'mirror', frame: mul(shift(x, y), rotation(TAU / 4)) });

const groups = {
  ii: strip(0, [shift(2, 0)], [above(0), below(0), above(1), below(1)], 0),
  ix: strip(-0.578, [glide(1, 0), shift(2, 0)], [cross(0, 0), below(0), below(1)], 0),
  'i*': strip(-0.5, [level(0), shift(2, 0)], [mirror(0, 0), below(0), below(1)], 0),
  '*ii': strip(0, [upright(0), upright(1)], [beside(0, 0), above(0.5), below(0.5)]),
  i22: strip(-0.578, [turn(0, 0), turn(1, 0)], [cone(0, 0), cone(1, 0), below(0), below(1)]),
  '2*i': strip(-0.5, [upright(0), upright(1), turn(0.5, 0)], [cone(0.5, 0), beside(1, -0.4), below(0.5)]),
  '*i22': strip(-0.578, [level(0), upright(0), upright(1)], [corner(0, 0), corner(1, 0), below(0.5)]),
  o: row([0.137 * wide, 0.289 * high], [shift(wide, 0), shift(0, high)], [free(0, 0)], {
    opening: I3,
    tiles: half(wide / 2),
    repeat: oblong,
  }),
  2222: row([0.542, 0.286], [shift(2, 0), shift(0, 2), turn(1, 0)], around(cone, 1, 1), squares),
  '**': row([0.274, 0.578], [level(0), level(1), shift(2, 0)], [mirror(0, 0), mirror(0, 1)], between),
  '*x': row([0.563, 0.578], [level(0), glide(1, 1)], [mirror(0, 0), cross(0, 1)]),
  xx: row([0.274, 0.578], [glide(1, 0), shift(0, 2)], [cross(1, 0), cross(1, 1)], between),
  '22*': row([0.542, 0.572], [level(0), turn(0, 1), shift(2, 0)], [cone(0, 1), cone(1, 1), mirror(0, 0)]),
  '22x': row([0.542, 0.572], [turn(0, 0), glide(1, 1), shift(2, 0)], [cone(0, 0), cone(1, 0), cross(0, 1)]),
  '2*22': row(
    [-0.612, 1.064],
    [level(0), upright(0), turn(-1, 1)],
    [cone(1, 1), corner(0, 0), corner(2, 0)],
    squares,
  ),
  '*2222': row(
    [0.542 * wide, 0.286 * high],
    [level(0), level(high), upright(0), upright(wide)],
    around(corner, wide, high),
    { opening: shift(Math.SQRT1_2, Math.SQRT1_2), tiles: square(high / 2), repeat: oblong },
  ),
  '*632': triangle([6, 3, 2], 2, [0.563, 0.867]),
  632: triangle([6, 3, 2], 1, [0.563, 0.867]),
  '*442': triangle([4, 4, 2], 2, [0.386, 0.742]),
  442: triangle([4, 4, 2], 1, [0.386, 0.742]),
  '*333': triangle([3, 3, 3], 2, [0.563, 0.867]),
  333: triangle([3, 3, 3], 1, [0.685, 0.429]),
  '4*2': triangle([4, 4, 2], 2, [0.542, 0.286], (a, b, c) => ({
    steps: [E.turn(a, 4), E.mirror(c, E.mix(a, b, 0.5))],
    features: [feature('cone', a, 4), feature('corner', c, 2)],
    tiles: mirrored(E, [a, c, E.mix(a, b, 0.5)]),
  })),
  '3*3': triangle([3, 3, 3], 2, [0.685, 0.429], (a, b, c) => ({
    steps: [level(0), E.mirror(a, E.mix(b, c, 0.5)), E.turn(b, 3)],
    features: [feature('cone', b, 3), feature('corner', a, 3)],
    tiles: mirrored(E, [a, at(b[0], 0), b]),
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

export function flat({ sig }) {
  // 236 and *263 are other spellings of 632 and *632.
  const key = sig.replace(/[\di]+/g, (run) => [...run].sort().reverse().join(''));
  // Of two slides as short as each other the one that goes up. These four have one that is shorter.
  const shortest = { '*x': 180, '22*': 180, '22x': 180, '2*22': 135 }[key] ?? 90;
  const usual = { opening: shift(0.5, 0.5), tiles: half(0.5), repeat: [4, 4], shortest };
  return { ...usual, ...groups[key], savedView, viewOf };
}
