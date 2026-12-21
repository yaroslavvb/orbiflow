// The flat cell has area 2. For an oblique lattice keep the metric in
// the user’s original basis and reduce only the two translation vectors
// used to find adjacent copies.
import { compose, geometry, invIso, rotation } from './math.js';
import { orbitFaces } from './cell.js';
const E = geometry('E');
const shift = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
const mirror = (x, y = 0, angle = 0) => {
  const c = Math.cos(2 * angle),
    s = Math.sin(2 * angle);
  return compose(shift(x, y), [c, s, 0, s, -c, 0, 0, 0, 1], shift(-x, -y));
};
const turn = (x, y, n = 2) => E.rotate([x, y, 1], (2 * Math.PI) / n);
const point = (x, y) => [x, y, 1];
const right = Math.PI / 2;
function basis(x, y, h) {
  let a = [x, 0],
    b = [y, h];
  const sq = ([u, v]) => u * u + v * v;
  for (;;) {
    if (sq(b) < sq(a)) [a, b] = [b, a];
    const m = Math.round((a[0] * b[0] + a[1] * b[1]) / sq(a));
    if (!m) return [shift(...a), shift(...b)];
    b = b.map((v, i) => v - m * a[i]);
  }
}

function metric(sig, raw) {
  const defaults = {
    o: '1.41421_0',
    2222: '01.32_2_0_0',
    '*2222': '1.41421',
    '**': '2',
    '*x': '2',
    xx: '2',
    '22*': '2',
    '22x': '2',
    '2*22': '2',
  };
  const origin = defaults[sig];
  if (!origin && raw == null) return {};
  const fail = () => {
    throw Error('Invalid e parameter for ' + sig + '.');
  };
  if (!origin || (raw != null && typeof raw !== 'string' && !Number.isFinite(raw))) fail();
  const fields = String(raw ?? origin).split('_');
  if (fields.length !== origin.split('_').length) fail();
  const pairing = sig === '2222' ? fields.shift() : null;
  if (pairing && !/^[0-3]{2}\.[0-3]{2}$/.test(pairing)) fail();
  const named = pairing?.replace('.', '').split('').map(Number);
  if (named && new Set(named).size !== 4) fail();
  const values = fields.map((v) => Number((+v).toFixed(5)));
  const [L, tw = 0, show = 0] = values;
  if (
    fields.some((v) => !v.trim()) ||
    !values.every(Number.isFinite) ||
    L < 0.05 ||
    L > 100 ||
    Math.abs(tw) > 1 ||
    ![0, 1].includes(show)
  )
    fail();
  return { L, tw, named, e: [...(pairing ? [pairing] : []), ...values].join('_') };
}

export function wallpaperSurface(signature, input) {
  const { sig, mirrors, orders } = signature;
  const key =
    mirrors.length === 1 && mirrors[0].length === 3
      ? '*' + [...mirrors[0]].sort((a, b) => b - a).join('')
      : orders.length === 3
        ? [...orders].sort((a, b) => b - a).join('')
        : sig;
  const { L, tw, named, e } = metric(key, input.e);
  if (input.p != null || input.c != null) throw Error('Invalid hyperbolic parameters for ' + sig);
  const spec = e ? { sig, e } : { sig };
  const h = 2 / L;
  let center,
    opening,
    steps,
    flatHalf = 0;
  const features = [];
  function feature(kind, x, y, order, fi = features.length) {
    features.push({ kind, order, fi, D: shift(x, y) });
  }
  // Use generic off-axis seeds so a stabilizer cannot hide a side.
  if (key === '2222') {
    const w = L / 2,
      b = L * tw;
    center = point(0.542 * w + 0.286 * b, 0.286 * h);
    // The other coset is a half-turn followed by a lattice vector.
    // Choose its representative near the observer even in a thin torus.
    const lattice = basis(L, 2 * b, 2 * h);
    const [[, , u, , , v], [, , x, , , y]] = lattice;
    const [a, c] = center,
      area = u * y - v * x;
    const i = Math.round((2 * (a * y - c * x)) / area),
      j = Math.round((2 * (u * c - v * a)) / area);
    steps = [...lattice, turn((i * u + j * x) / 2, (i * v + j * y) / 2)];
    opening = shift((w + b) / 2, h / 2);
    flatHalf = h / 2;
    [
      [0, 0],
      [w, 0],
      [b, h],
      [w + b, h],
    ].forEach(([x, y], i) => feature('cone', x, y, 2, named[i]));
    features.sort((a, b) => a.fi - b.fi);
  } else if (key === 'o') {
    steps = basis(L, L * tw, h);
    center = point(L * (0.137 + 0.289 * tw), 0.289 * h);
    opening = shift(0, 0);
    feature('free', 0, 0, 1);
  } else if (L) {
    const w = L / 2,
      bottom = mirror(0);
    opening = shift(key === '**' || key === 'xx' ? 1 : 0.5, 0.5);
    center = point(0.542 * w, 0.572 * h);
    switch (key) {
      case '**':
        steps = [bottom, mirror(0, h), shift(L, 0)];
        center = point(0.137 * L, 0.578 * h);
        feature('mirror', 0, 0);
        feature('mirror', 0, h);
        break;
      case '*x':
        steps = [bottom, compose(shift(w, 0), mirror(0, h))];
        center = point(0.563 * w, 0.578 * h);
        feature('mirror', 0, 0);
        feature('cross', 0, h);
        break;
      case 'xx':
        steps = [compose(shift(w, 0), bottom), shift(0, 2 * h)];
        center = point(0.137 * L, 0.578 * h);
        feature('cross', w, 0);
        feature('cross', w, h);
        break;
      case '22*':
        steps = [bottom, turn(0, h), shift(L, 0)];
        feature('cone', 0, h, 2);
        feature('cone', w, h, 2);
        feature('mirror', 0, 0);
        break;
      case '22x':
        steps = [turn(0, 0), compose(shift(w, 0), mirror(0, h)), shift(L, 0)];
        feature('cone', 0, 0, 2);
        if (w > 2 * h) feature('cone', 0, 2 * h, 2);
        else feature('cone', w, 0, 2);
        feature('cross', w < h ? w : 0, h);
        break;
      case '*2222':
        steps = [bottom, mirror(0, h), mirror(0, 0, right), mirror(L, 0, right)];
        center = point(0.542 * L, 0.286 * h);
        // Keep the camera anchored to the square reference metric when L changes.
        opening = shift(Math.SQRT1_2, Math.SQRT1_2);
        flatHalf = h / 2;
        for (const [x, y] of [
          [0, 0],
          [L, 0],
          [L, h],
          [0, h],
        ])
          feature('corner', x, y, 2);
        break;
      case '2*22':
        steps = [bottom, mirror(0, 0, right), turn(-w, h)];
        center = point(-0.612 * w, 1.064 * h);
        flatHalf = h / 2;
        feature('cone', w, h, 2);
        feature('corner', 0, 0, 2);
        if (L > 2) feature('corner', 0, 2 * h, 2);
        else feature('corner', L, 0, 2);
    }
  } else {
    // A triangle and its double have equal angles. Normalize the triangle
    // by area before taking its orientation-preserving subgroup.
    const pure = key.startsWith('*'),
      area = pure ? 2 : 1;
    const square = key.includes('4'),
      hex = key.includes('6');
    const w = Math.sqrt(square ? 2 * area : hex ? 2 * area * Math.sqrt(3) : area * Math.sqrt(3));
    const y = square ? w : w / Math.sqrt(3);
    const shape = hex ? [6, 3, 2] : square ? [4, 4, 2] : [3, 3, 3];
    const tri = [[0, 0], [w, y], square || hex ? [w, 0] : [0, 2 * y]];
    opening = shift(w / 2, hex ? y / 3 : y / 2);
    center = square ? point(0.386 * w, 0.742 * y) : point(0.563 * w, 0.867 * y);
    if (key === '4*2') {
      steps = [turn(0, 0, 4), mirror(2, 0, -Math.PI / 4)];
      center = point(1.084, 0.572);
      opening = shift(1, 1);
      feature('cone', 0, 0, 4);
      feature('corner', 2, 0, 2);
    } else if (key === '3*3') {
      const a = Math.sqrt(2 * Math.sqrt(3));
      steps = [mirror(0), mirror(0, 0, Math.PI / 3), turn(a, a / Math.sqrt(3), 3)];
      center = point(0.685 * a, (0.429 * a) / Math.sqrt(3));
      opening = shift(a / 2, a / Math.sqrt(12));
      feature('cone', a, a / Math.sqrt(3), 3);
      feature('corner', 0, 0, 3);
    } else {
      const [a, b, c] = tri;
      const edge = ([x, y], [u, v]) => mirror(x, y, Math.atan2(v - y, u - x));
      steps = pure ? [edge(a, b), edge(a, c), edge(b, c)] : tri.map((p, i) => turn(...p, shape[i]));
      // Choose an interior seed in the desired chamber.
      if (key === '333') center = point(0.685 * w, 0.429 * y);
      tri.forEach((p, i) => feature(pure ? 'corner' : 'cone', ...p, shape[i]));
    }
  }
  function camera(v) {
    if (!v) return opening;
    const [x, y, a, f] = v.split('_');
    if (![x, y, a].every((t) => Number.isFinite(+t))) return opening;
    return invIso('E', compose(shift(+x, +y), rotation(+a), [1, 0, 0, 0, f === 'f' ? -1 : 1, 0, 0, 0, 1]));
  }
  return {
    kind: 'E',
    center,
    spec,
    features,
    faces: orbitFaces('E', center, steps),
    area: 2,
    model: { opening, camera, flatHalf },
  };
}
