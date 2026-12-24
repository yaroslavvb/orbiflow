// How a picture moves, in four numbers.
//
// A motion of the plane or of the hyperbolic disc is two complex numbers a and b. In the conformal picture it takes
// the point w to (a w + b) / (a̅ − k b̅ w), where k is the curvature: 0 for the plane, −1 for the disc. On the plane w
// is half the usual coordinate. These are the spinors of mini/math.js, which its shaders use too.
//
// A steady motion has a generator [turn, x, y]. After t steps the picture has gone exp(t X), along the true arc, so a
// shutter can ask where a point was at any moment and never cuts a corner.
export const still = [1, 0, 0, 0];

/** The motion m after the motion n. */
export function after(k, [a, b, c, d], [p, q, r, s]) {
  return [
    a * p - b * q - k * (c * r + d * s),
    a * q + b * p - k * (d * r - c * s),
    a * r - b * s + c * p + d * q,
    a * s + b * r + d * p - c * q,
  ];
}
export const undo = ([a, b, c, d]) => [a, -b, -c, -d];

/** Where a motion takes a point. */
export function move(k, [a, b, c, d], [x, y]) {
  const [u, v] = [a * x - b * y + c, a * y + b * x + d];
  const [p, q] = [a - k * (c * x + d * y), -b - k * (c * y - d * x)];
  const size = p * p + q * q;
  return [(u * p + v * q) / size, (v * p - u * q) / size];
}

/** The motion of t steps of a generator. */
export function exp(k, [turn, x, y], t = 1) {
  const square = turn * turn + k * (x * x + y * y);
  const q = Math.sqrt(Math.abs(square));
  const [c, s] = square > 0 ? [Math.cos(q * t), Math.sin(q * t)] : [Math.cosh(q * t), Math.sinh(q * t)];
  const part = q < 1e-9 ? t : s / q;
  return [c, turn * part, x * part, y * part];
}

/** The generator that makes a motion in one step, by the shorter way round. */
export function log(k, m) {
  const [c, turn, x, y] = m[0] < 0 ? m.map((v) => -v) : m; // m and −m are one motion
  const square = turn * turn + k * (x * x + y * y);
  const s = Math.sqrt(Math.abs(square));
  const q = square > 0 ? Math.atan2(s, c) : Math.asinh(s);
  return [turn, x, y].map((v) => (s < 1e-9 ? v : (v * q) / s));
}

/** The motion that goes straight from one point to another. */
export function carry(k, [x, y], [u, v]) {
  // On the disc by way of the middle, where a straight line is one: away from p, then on to where q is from there.
  const lift = ([x, y]) => [1, 0, x, y].map((n) => n / Math.sqrt(1 + k * (x * x + y * y)));
  const from = lift([x, y]);
  return after(k, after(k, from, lift(move(k, undo(from), [u, v]))), undo(from));
}

/** The same motion as a matrix by rows, for the cameras of mini. */
export function matrixOf(k, [a, b, c, d]) {
  const [p, q] = [a * a - b * b, 2 * a * b];
  const [r, s] = [k * (c * c - d * d), 2 * k * c * d];
  return [
    ...[p - r, -q - s, 2 * (a * c - b * d)],
    ...[q - s, p + r, 2 * (a * d + b * c)],
    ...[-2 * k * (a * c + b * d), -2 * k * (a * d - b * c), a * a + b * b - k * (c * c + d * d)],
  ];
}

// ---- past an eye

// Past an eye that goes straight on the picture does not move as the disc does. At any one moment it is still a flow
// w' = b + 2a w − c w², with complex numbers, and for a short time that is exp of the matrix (a, b; c, −a). The whole
// way is a motion after a shift (aim.js).
const times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];

/** How fast a steady motion takes a point on, in the units of the picture for a step. */
export function speedAt(k, [turn, x, y], w) {
  const pull = times([k * x, -k * y], times(w, w));
  return [x - 2 * turn * w[1] + pull[0], y + 2 * turn * w[0] + pull[1]];
}
/** That flow: a, b, c and the square a² + b c. `eye` is what the eye goes in a step. */
export function past(k, [turn, x, y], eye = [0, 0]) {
  const b = [x - eye[0], y - eye[1]];
  const c = [-k * x, k * y];
  const square = plus([-turn * turn, 0], times(b, c));
  return [0, turn, ...b, ...c, ...square];
}
const terms = 14; // of the two series, enough for a turn or a slide of the whole picture in a step
/** What t steps of it do, as four complex numbers a, b, c, d that take w to (a w + b) / (c w + d). */
export function wayOf(flow, t = 1) {
  const [a, b, c, square] = [0, 2, 4, 6].map((i) => flow.slice(i, i + 2));
  const x = square.map((v) => v * t * t);
  let [even, odd] = [[1, 0], [1, 0]];
  for (let n = terms; n > 1; n -= 2) {
    even = plus([1, 0], times(x, even).map((v) => v / (n * (n - 1))));
    odd = plus([1, 0], times(x, odd).map((v) => v / (n * (n + 1))));
  }
  odd = odd.map((v) => v * t);
  const turn = times(odd, a);
  return [...plus(even, turn), ...times(odd, b), ...times(odd, c), even[0] - turn[0], even[1] - turn[1]];
}
const parts = (m) => [0, 2, 4, 6].map((i) => m.slice(i, i + 2));
/** The way m after the way n. */
export function joined(m, n) {
  const [[a, b, c, d], [p, q, r, s]] = [parts(m), parts(n)];
  const row = (x, y) => [...plus(times(x, p), times(y, r)), ...plus(times(x, q), times(y, s))];
  return [...row(a, b), ...row(c, d)];
}
/** Where a way takes a point. */
export function goes(way, w) {
  const [a, b, c, d] = parts(way);
  const [[u, v], [p, q]] = [plus(times(a, w), b), plus(times(c, w), d)];
  const size = p * p + q * q;
  return [(u * p + v * q) / size, (v * p - u * q) / size];
}
