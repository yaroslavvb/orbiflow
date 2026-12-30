// bounce.js — hard balls in a box, and nothing else: a ball goes straight on at one speed until it meets a wall or another ball.
// Balls of equal mass that meet change over the parts of their speeds that lie along the line between their centres; no energy
// is lost. Nothing is drawn towards an end, and no colour is asked about: the law does not know which ball is red.
//
// It goes from one meeting to the next, whose moment is the root of a quadratic, so there is no time step and no overlap.
// Only + − × ÷ and √ are used, which every browser rounds alike: the same start gives the same film to the last digit.

/** When two balls touch that are `x, y` apart and part at `u, v`, for centres `d` apart at a touch; Infinity if never. */
export function meet(x, y, u, v, d) {
  const b = x * u + y * v;
  if (b >= 0) return Infinity;
  const c = x * x + y * y - d * d, a = u * u + v * v, q = b * b - a * c;
  return q <= 0 ? Infinity : Math.max(0, c / (Math.sqrt(q) - b));
}

/** Let the balls run for `T` from the places `x` and the speeds `v` (x and y of each in turn).
 *  Gives every meeting [when, ball, ball], or [when, ball, −1] at a side wall and −2 at floor or ceiling, and `x`, `v` at the end.
 *  `each` is told of every meeting before the speeds change. The balls weigh the same, unless `mass` says otherwise (the search does). */
export function run({ x: x0, v: v0, r, half, T, mass, each, most = 1e5 }) {
  const N = x0.length / 2, x = Float64Array.from(x0), v = Float64Array.from(v0), when = new Float64Array(N), whom = new Int32Array(N), hits = [];
  let now = 0;
  const pair = (i, j) => now + meet(x[2 * i] - x[2 * j], x[2 * i + 1] - x[2 * j + 1], v[2 * i] - v[2 * j], v[2 * i + 1] - v[2 * j + 1], 2 * r);
  const look = (i) => {
    when[i] = Infinity; whom[i] = i;
    for (const k of [0, 1]) {
      const s = v[2 * i + k], t = s ? now + Math.max(0, ((s > 0 ? half[k] - r : r - half[k]) - x[2 * i + k]) / s) : Infinity;
      if (t < when[i]) { when[i] = t; whom[i] = -1 - k; }
    }
    for (let j = 0; j < N; j++) if (j !== i) { const t = pair(i, j); if (t < when[i]) { when[i] = t; whom[i] = j; } if (t < when[j]) { when[j] = t; whom[j] = i; } }
  };
  for (let i = 0; i < N; i++) look(i);
  for (;;) {
    let i = 0;
    for (let k = 1; k < N; k++) if (when[k] < when[i]) i = k;
    const t = when[i], j = whom[i], end = !(t < T), dt = (end ? T : t) - now;
    for (let k = 0; k < 2 * N; k++) x[k] += v[k] * dt;
    if (end || hits.length >= most) return { hits, x, v, whole: end };
    now = t; hits.push([t, i, j]); each?.(t, i, j, x, v);
    if (j < 0) v[2 * i - 1 - j] = -v[2 * i - 1 - j];
    else {
      const a = x[2 * i] - x[2 * j], b = x[2 * i + 1] - x[2 * j + 1], p = ((v[2 * i] - v[2 * j]) * a + (v[2 * i + 1] - v[2 * j + 1]) * b) / (a * a + b * b);
      const f = mass ? (2 * mass[j]) / (mass[i] + mass[j]) * p : p, g = mass ? 2 * p - f : p;
      v[2 * i] -= f * a; v[2 * i + 1] -= f * b; v[2 * j] += g * a; v[2 * j + 1] += g * b;
    }
    // look again for the two that met, and for all that were to meet one of them
    const old = []; for (let k = 0; k < N; k++) if (k === i || k === j || whom[k] === i || (j >= 0 && whom[k] === j)) old.push(k);
    for (const k of old) when[k] = Infinity;
    for (const k of old) look(k);
  }
}
