// The seventeen flat groups, with cells of area 2. Each gives its generating
// motions, an observer off every axis so that no stabilizer hides a side, the
// opening view and the named points.
import { I3, TAU, apply, compose, flip, inv, mul, rotation, spaces, sum, times } from '../math.js';
import { marker, triangular } from './cell.js';

const E = spaces.E;
const at = (x, y) => [x, y, 1];
const shift = (x, y) => E.lift(at(x, y));
const turn = (p, n = 2) => E.rotate(p, TAU / n);
// Mirrors along the lines of constant y and of constant x.
const level = (y) => E.reflect([0, 1, -y]),
  upright = (x) => E.reflect([1, 0, -x]);
const glide = (x, y) => mul(shift(x, 0), level(y));
const mark = marker(E);

// Reduce the lattice of (x, 0) and (y, h) to two short vectors, which are
// enough to find the adjacent copies. The metric stays in the user's basis.
function basis(x, y, h) {
  let a = [x, 0],
    b = [y, h];
  const inner = ([u, v], [x, y]) => u * x + v * y;
  for (;;) {
    if (inner(b, b) < inner(a, a)) [a, b] = [b, a];
    const m = Math.round(inner(a, b) / inner(a, a));
    if (!m) return [a, b];
    b = sum(b, times(-m, a));
  }
}

// These groups can be stretched. A cell is L long and h high, w is half its
// length and t the twist of an oblique lattice.
const elastic = {
  o: (L, h, w, t) => ({
    center: at(L * (0.137 + 0.289 * t), 0.289 * h),
    steps: basis(L, L * t, h).map((v) => shift(...v)),
    opening: I3,
    features: [mark('free', at(0, 0))],
  }),
  2222(L, h, w, t, names) {
    const b = L * t,
      center = at(0.542 * w + 0.286 * b, 0.286 * h),
      cones = [at(0, 0), at(w, 0), at(b, h), at(w + b, h)];
    // The other coset is a half-turn followed by a lattice vector. Choose
    // its representative near the observer even in a thin torus.
    const lattice = basis(L, 2 * b, 2 * h),
      [[u, v], [x, y]] = lattice,
      frame = [u, x, 0, v, y, 0, 0, 0, 1];
    const nearest = apply(inv(frame), center).map((c) => Math.round(2 * c) / 2);
    return {
      center,
      steps: [...lattice.map((v) => shift(...v)), turn(apply(frame, nearest))],
      opening: shift((w + b) / 2, h / 2),
      flatHalf: h / 2,
      features: [0, 1, 2, 3].map((name) => mark('cone', cones[names.indexOf(name)], 2)),
    };
  },
  '**': (L, h) => ({
    center: at(0.137 * L, 0.578 * h),
    steps: [level(0), level(h), shift(L, 0)],
    opening: shift(1, 0.5),
    features: [mark('mirror', at(0, 0)), mark('mirror', at(0, h))],
  }),
  '*x': (L, h, w) => ({
    center: at(0.563 * w, 0.578 * h),
    steps: [level(0), glide(w, h)],
    opening: shift(0.5, 0.5),
    features: [mark('mirror', at(0, 0)), mark('cross', at(0, h))],
  }),
  xx: (L, h, w) => ({
    center: at(0.137 * L, 0.578 * h),
    steps: [glide(w, 0), shift(0, 2 * h)],
    opening: shift(1, 0.5),
    features: [mark('cross', at(w, 0)), mark('cross', at(w, h))],
  }),
  '22*': (L, h, w) => ({
    center: at(0.542 * w, 0.572 * h),
    steps: [level(0), turn(at(0, h)), shift(L, 0)],
    opening: shift(0.5, 0.5),
    features: [mark('cone', at(0, h), 2), mark('cone', at(w, h), 2), mark('mirror', at(0, 0))],
  }),
  '22x': (L, h, w) => ({
    center: at(0.542 * w, 0.572 * h),
    steps: [turn(at(0, 0)), glide(w, h), shift(L, 0)],
    opening: shift(0.5, 0.5),
    features: [
      mark('cone', at(0, 0), 2),
      mark('cone', w > 2 * h ? at(0, 2 * h) : at(w, 0), 2),
      mark('cross', at(w < h ? w : 0, h)),
    ],
  }),
  '2*22': (L, h, w) => ({
    center: at(-0.612 * w, 1.064 * h),
    steps: [level(0), upright(0), turn(at(-w, h))],
    opening: shift(0.5, 0.5),
    flatHalf: h / 2,
    features: [
      mark('cone', at(w, h), 2),
      mark('corner', at(0, 0), 2),
      mark('corner', L > 2 ? at(0, 2 * h) : at(L, 0), 2),
    ],
  }),
  '*2222': (L, h) => ({
    center: at(0.542 * L, 0.286 * h),
    steps: [level(0), level(h), upright(0), upright(L)],
    // Keep the camera anchored to the square reference metric when L changes.
    opening: shift(Math.SQRT1_2, Math.SQRT1_2),
    flatHalf: h / 2,
    features: [at(0, 0), at(L, 0), at(L, h), at(0, h)].map((p) => mark('corner', p, 2)),
  }),
};

// A turn of order above two fixes the shape of the lattice. The cell of a
// kaleidoscope is a triangle of area 2. For the turns alone it is a triangle
// of area 1 with its mirror image. The observer is given in units of w and y.
function triangle(orders, area, [u, v], parts = (...abc) => triangular(E, abc, orders, area === 2)) {
  const right = orders[2] === 2,
    slope = orders[0] === 4 ? 1 : Math.sqrt(3);
  const w = Math.sqrt((right ? 2 : 1) * area * slope),
    y = w / slope;
  return {
    center: at(u * w, v * y),
    opening: shift(w / 2, y / (orders[0] === 6 ? 3 : 2)),
    ...parts(at(0, 0), at(w, y), right ? at(w, 0) : at(0, 2 * y)),
  };
}
const rigid = {
  '*632': triangle([6, 3, 2], 2, [0.563, 0.867]),
  632: triangle([6, 3, 2], 1, [0.563, 0.867]),
  '*442': triangle([4, 4, 2], 2, [0.386, 0.742]),
  442: triangle([4, 4, 2], 1, [0.386, 0.742]),
  '*333': triangle([3, 3, 3], 2, [0.563, 0.867]),
  333: triangle([3, 3, 3], 1, [0.685, 0.429]),
  '4*2': triangle([4, 4, 2], 2, [0.542, 0.286], (a, b, c) => ({
    steps: [turn(a, 4), E.mirror(c, E.mix(a, b, 0.5))],
    features: [mark('cone', a, 4), mark('corner', c, 2)],
  })),
  '3*3': triangle([3, 3, 3], 2, [0.685, 0.429], (a, b, c) => ({
    steps: [level(0), E.mirror(a, E.mix(b, c, 0.5)), turn(b, 3)],
    features: [mark('cone', b, 3), mark('corner', a, 3)],
  })),
};

// The parameter e is the length, followed by the twist for o and 2222. A
// pillow first names its cones in two pairs, and last says if its cut shows.
function stretched(key, raw) {
  const standard = { o: '1.41421_0', 2222: '01.32_2_0_0', '*2222': '1.41421' }[key] ?? '2',
    text = raw ?? standard,
    fields = String(text).split('_'),
    pillow = key === '2222';
  const values = fields.map((v, i) => (pillow && !i ? v : v.trim() ? Number((+v).toFixed(5)) : NaN)),
    [L, t = 0, show = 0] = values.slice(+pillow);
  if (
    !elastic[key] ||
    typeof text === 'object' ||
    fields.length !== standard.split('_').length ||
    (pillow && !/^(?!.*(\d).*\1)[0-3]{2}\.[0-3]{2}$/.test(fields[0])) ||
    !(L >= 0.05 && L <= 100 && Math.abs(t) <= 1 && [0, 1].includes(show))
  )
    throw Error('Invalid e parameter for ' + key + '.');
  const tile = elastic[key](L, 2 / L, L / 2, t, fields[0].replace('.', ''));
  return { ...tile, parameters: { e: values.join('_') } };
}

// A saved view is a translation and an angle x_y_a, then _f if reflected.
function savedView(v) {
  const [x, y, a, f] = v.split('_');
  if (![x, y, a].every((t) => Number.isFinite(+t))) return;
  return E.inverse(compose(shift(+x, +y), rotation(+a), flip(1, f === 'f' ? -1 : 1)));
}

function viewOf(pose) {
  const m = E.inverse(pose),
    turned = m[0] * m[4] - m[1] * m[3] < 0;
  return [m[2], m[5], Math.atan2(m[3], m[0])].map((x) => +x.toFixed(10)).join('_') + (turned ? '_f' : '');
}

export function wallpaper({ sig }, { p, c, e }) {
  // 236 and *263 are other spellings of 632 and *632.
  const key = sig.replace(/\d+/g, (run) => [...run].sort().reverse().join(''));
  const tile = (e == null && rigid[key]) || stretched(key, e);
  if (p != null || c != null) throw Error('Invalid hyperbolic parameters for ' + sig);
  return { ...tile, savedView, viewOf };
}
