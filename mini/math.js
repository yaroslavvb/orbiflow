// Numbers, vectors and matrices, and the three spaces that surfaces live in.
export const TAU = 2 * Math.PI;
export const clamp = (x, low, high) => Math.max(low, Math.min(x, high));
export const mix = (a, b, t) => a + (b - a) * t;
export const mod = (x, n) => ((x % n) + n) % n;
export const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
export const range = (n) => Array.from({ length: n }, (_, i) => i);
export const total = (list) => list.reduce((a, b) => a + b, 0);
// The one that so large a part of some numbers does not reach, such as the middle one for a half.
export const quantile = (list, part) => list.toSorted((a, b) => a - b)[Math.floor(part * list.length)];
export const isWhole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
// The item with the least of some number. Of those that differ by no more than the slack, the first.
export const leastBy = (list, of, slack = 0) =>
  list.reduce((a, b) => (of(b) < of(a) - slack ? b : a), list[0]);
// The room for a list in a shader. It goes up in steps, so that most surfaces share a program.
export const room = (n, step) => step * Math.ceil(Math.max(n, 1) / step);

// Points are columns, transforms are row-major, and a line is the covector
// that vanishes on it. One projective convention covers the plane z = 1, the
// unit sphere and the upper sheet of the unit hyperboloid.
export const ORIGIN = [0, 0, 1];
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const sum = (a, b) => a.map((x, i) => x + b[i]);
export const minus = (a, b) => a.map((x, i) => x - b[i]);
export const times = (s, a) => a.map((x) => s * x);
export const blend = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
export const unit = (a, length = Math.hypot(...a)) => a.map((x) => x / length);
// How large the numbers of a view may be. A hand stops before that, and a link with larger ones is refused.
export const inReach = (numbers) => numbers.every((x) => Math.abs(x) <= 1e4);
export const near = (a, b, error = 1e-5) => a.every((x, i) => Math.abs(x - b[i]) < error);
export const matDiff = (a, b) => Math.max(...minus(a, b).map(Math.abs));
export const azimuth = ([x, y]) => Math.atan2(y, x);
export const bearingOf = (direction) => (azimuth(direction) * 360) / TAU; // in degrees
export const degrees = (angle) => mod(Math.round(angle), 360); // whole ones, as a dial shows them
export const angleBetween = (a, b) => Math.abs(mod(a - b + 540, 360) - 180); // by how many two directions differ
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = ([a, b, c], [u, v, w]) => [b * w - c * v, c * u - a * w, a * v - b * u];

export const rows = (m) => [m.slice(0, 3), m.slice(3, 6), m.slice(6)];
export const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const apply = (m, [x, y, z]) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];
export function mul(a, b) {
  const [u, v, w] = rows(a);
  const columns = transpose(b);
  return [...apply(columns, u), ...apply(columns, v), ...apply(columns, w)];
}
export const placeOf = (frame) => apply(frame, ORIGIN); // where it stands
export const compose = (...matrices) => matrices.reduce(mul);
export function det(m) {
  const [a, b, c] = rows(m);
  return dot(a, cross(b, c));
}
export function inv(m) {
  const [a, b, c] = rows(m);
  return unit(transpose([...cross(b, c), ...cross(c, a), ...cross(a, b)]), det(m));
}

export function rotation(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}
export const flip = (x, y) => [x, 0, 0, 0, y, 0, 0, 0, 1];
// A step t along the horocycle through the pole. It keeps the ideal point TIP.
export function horo(t) {
  const h = (t * t) / 2;
  return [1, t, t, -t, 1 - h, -h, t, h, 1 + h];
}
export const TIP = [0, -1, 1];
// How fast a motion begins: across, up and round, in a second.
export const velocityOf = (motion) => [2, 5, 3].map((i) => 1e3 * motion(1e-3)[i]);

// The three spaces are one construction. The curvature k enters through the form
// x² + y² + k z², with the sine and cosine of the matching circle, which for the plane is a line.
function space(kind, k, sine = (d) => d, cosine = () => 1) {
  const G = {
    kind,
    curvature: k,
    sine,
    // The direction across a line, from its covector, and back if the space is curved.
    dual: ([x, y, z]) => [x, y, k * z],
    // The nearest point of a line, up to its length.
    onto: (line, p) => sum(p, times(-dot(line, p), G.dual(line))),
    form: (a, b) => a[0] * b[0] + a[1] * b[1] + k * a[2] * b[2],
    norm: (p) => unit(p, k ? Math.sqrt(Math.abs(G.form(p, p))) : p[2]),
    middle: (points) => G.norm(points.reduce(sum)),
    polar(distance, angle) {
      const r = sine(distance);
      return [r * Math.cos(angle), r * Math.sin(angle), cosine(distance)];
    },
    dist(p, q) {
      const v = minus(p, q);
      const chord = Math.sqrt(Math.max(0, G.form(v, v)));
      if (k > 0) return 2 * Math.atan2(chord, Math.hypot(...sum(p, q)));
      return k < 0 ? 2 * Math.asinh(chord / 2) : chord;
    },
    mix(p, q, t) {
      const d = G.dist(p, q);
      if (!d) return p;
      if (k > 0 && Math.PI - d < 1e-7) return apply(G.frame(p, q), G.polar(t * d, 0));
      return sum(times(sine((1 - t) * d) / sine(d), p), times(sine(t * d) / sine(d), q));
    },

    // The adjoint of an isometry undoes it. The flat form cannot see a
    // translation, which has to be carried back separately.
    inverse: ([a, b, x, c, d, y, u, v, w]) =>
      k ? [a, c, k * u, b, d, k * v, k * x, k * y, w] : [a, c, -a * x - c * y, b, d, -b * x - d * y, 0, 0, 1],
    // 1, or −1 for a motion that turns the space over. On the hyperboloid this minor
    // is det(M) times the last entry, which is positive. It keeps its digits at the
    // distant walls of very thin collars, where the full determinant loses them.
    hand: (m) => Math.sign(k < 0 ? m[0] * m[4] - m[1] * m[3] : det(m)),

    // Reflection in the line n·p = 0, or in the line through two points. A
    // covector without unit length comes with its square.
    reflect: (n, square = 1) =>
      G.dual(n).flatMap((x, i) => n.map((y, j) => Number(i === j) - (2 * x * y) / square)),
    mirror(p, q) {
      const n = cross(p, q);
      return G.reflect(n, G.form(n, n));
    },

    // A motion in four numbers, two complex ones a and b. In the conformal disc it takes
    // w = (x + iy) / (1 + z) to (a w + b) / (a̅ − k b̅ w), or the mirror image of w for one that
    // turns the space over. A matrix holds products of these numbers. So far out they keep more
    // digits than it does, and in the floats of a shader they reach twice as far.
    spinor(m) {
      const [a, b, x, c, d, y, , , z] = m;
      const hand = G.hand(m);
      const beyond = z < 0; // on the far half of a sphere a could vanish, and b cannot
      const square = beyond ? [hand * d - a, -hand * b - c] : [a + hand * d, c - hand * b];
      const half = azimuth(square) / 2;
      const [u, v] = [Math.cos(half), Math.sin(half)];
      const size = Math.sqrt((1 + Math.abs(z)) / 2);
      const one = [size * u, size * v];
      const other = [(u * x + v * y) / (2 * size), (u * y - v * x) / (2 * size)];
      return beyond ? [...other, ...one] : [...one, ...other];
    },
    // Its matrix again, from these numbers and its hand.
    matrixOf([u, v, x, y], hand) {
      const aa = u * u - v * v;
      const bb = k * (x * x - y * y);
      return [
        ...[aa - bb, 2 * hand * (-k * x * y - u * v), 2 * (u * x - v * y)],
        ...[2 * (u * v - k * x * y), hand * (aa + bb), 2 * (u * y + v * x)],
        ...[-2 * k * (u * x + v * y), -2 * k * hand * (u * y - v * x), u * u + v * v - k * x * x - k * y * y],
      ];
    },

    // Move the north pole to p without adding any rotation there.
    lift([x, y, z]) {
      if (k > 0 && z < -0.9999999) {
        const a = Math.atan2(y, x);
        const r = Math.hypot(x, y);
        return compose(rotation(a), [z, 0, r, 0, 1, 0, -r, 0, z], rotation(-a));
      }
      const c = -k / (1 + z);
      return [1 + c * x * x, c * x * y, x, c * x * y, 1 + c * y * y, y, -k * x, -k * y, z];
    },
    slide: (distance, angle = 0) => G.lift(G.polar(distance, angle)),
    // Stand at p and look toward another point, then turn by a further angle.
    frame(p, toward, turn = 0) {
      const A = G.lift(p);
      return mul(A, rotation(azimuth(apply(G.inverse(A), toward)) + turn));
    },
    // A motion about the pole, from the frame A instead.
    about: (A, M) => compose(A, M, G.inverse(A)),
    rotate: (p, angle) => G.about(G.lift(p), rotation(angle)),
    turn: (p, order = 2) => G.rotate(p, TAU / order),
    translate(p, q) {
      const A = G.lift(p);
      return G.about(A, G.lift(apply(G.inverse(A), q)));
    },
    // Remove accumulated drift, keeping the side of a reflected camera.
    fix: (m) => mul(G.frame(G.norm(placeOf(m)), [m[0], m[3], m[6]]), flip(1, G.hand(m))),
  };
  return G;
}
export const spaces = {
  S: space('S', 1, Math.sin, Math.cos),
  E: space('E', 0),
  H: space('H', -1, Math.sinh, Math.cosh),
};

// A turn of a ball in a link is a quaternion, with the opposite of the usual sign of w. That is the four
// numbers of the turn in another order, and the same change of order leads back.
const reorder = ([a, b, c, d]) => [-d, c, b, -a];
export const quaternionOf = (m) => reorder(spaces.S.spinor(m));
export function turnOf(quaternion) {
  const size = Math.hypot(...quaternion);
  if (quaternion.length === 4 && size > 1e-8 && isFinite(size))
    return spaces.S.matrixOf(unit(reorder(quaternion), size), 1);
}
