// engine.js — a strip of fluid that nothing can squeeze, in which some jets blow and their mirror images catch.
//
// It is the recipe of Orbiflow's Jets, small enough to read. One flow is solved, that of the jets that blow (`blown`). What the
// catching jets do is never solved: it is read from the recording of the first, at the mirrored place and the mirrored moment, and
// turned round (`caught`). The sum of the two is the wind, and the wind carries everything.
//
// The strip is cut into nx by ny square cells. It is w long and closes on itself (what leaves on the right comes in on the left), or it ends at two
// upright walls (`walls`). Above and below are walls that let the fluid slide and nothing through. The flow across the upright sides of the
// cells is kept in u (nx * ny numbers: side i is the left one of cell i, and side 0 is where the strip closes), that across the level ones in v (nx * (ny + 1)).
// The mirror stands upright in the middle, at x = 0. On a strip that closes there is another where it closes, at x = w / 2.

/** The Fourier transform of rows of n numbers, two rows at once, n a power of two. */
function fourier(n) {
  const bits = Math.round(Math.log2(n)), rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  const re = new Float64Array(n), im = new Float64Array(n);
  /** The rows of A that begin at p and q, taken as the two parts of one row of complex numbers: there (sign -1) and back (1). */
  return function run(A, p, q, sign) {
    for (let i = 0; i < n; i++) { const r = rev[i]; re[r] = A[p + i]; im[r] = A[q + i]; }
    for (let len = 2; len <= n; len *= 2) {
      const half = len / 2, step = n / len;
      for (let k = 0; k < half; k++) {
        const c = cos[k * step], s = sign * sin[k * step];
        for (let a = k; a < n; a += len) { const b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
      }
    }
    const part = sign > 0 ? 1 / n : 1;
    for (let i = 0; i < n; i++) { A[p + i] = part * re[i]; A[q + i] = part * im[i]; }
  };
}

export function createStrip({ nx = 128, ny = 80, w = 2, free = false } = {}) {
  if (ny % 2) throw new Error('an even number of rows');
  const d = w / nx, h = ny * d, U = nx * ny, size = U + nx * (ny + 1), C = nx * ny;
  const F = () => new Float32Array(size);                     // (a flow: u's numbers, then v's)
  const phi = new Float64Array(C), run = fourier(nx), cp = new Float64Array(C);
  // (the upright part of the pressure's equation, for each wave along the strip: what is the same in every step of Thomas's way of solving it)
  for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
    const b = 2 * Math.cos((2 * Math.PI * k) / nx) - 2 - (j > 0) - (j < ny - 1) - (k === 0 && j === 0 ? 1 : 0);
    cp[j * nx + k] = 1 / (b - (j > 0 ? cp[(j - 1) * nx + k] : 0));
  }
  /** How much more flows out of each cell than into it. */
  function parting(f, out) {
    for (let j = 0; j < ny; j++) { const a = j * nx; for (let i = 0; i < nx; i++) out[a + i] = f[a + (i + 1 < nx ? i + 1 : 0)] - f[a + i] + f[U + a + nx + i] - f[U + a + i]; }
    return out;
  }
  /** No squeezing: the pressure's slope takes off the flow whatever parts or gathers. Afterwards as much flows into every cell as out of it. `p`: the pressure, if it is wanted. */
  function press(f, p = null) {
    parting(f, phi);
    // (a row and the next are the two parts of one complex row: the equation has the same real numbers for both, so they need not be told apart)
    for (let j = 0; j < ny; j += 2) run(phi, j * nx, (j + 1) * nx, -1);
    split(1);
    for (let k = 0; k < nx; k++) phi[k] *= cp[k];
    for (let c = nx; c < C; c++) phi[c] = (phi[c] - phi[c - nx]) * cp[c];
    for (let c = C - nx - 1; c >= 0; c--) phi[c] -= cp[c] * phi[c + nx];
    split(-1);
    for (let j = 0; j < ny; j += 2) run(phi, j * nx, (j + 1) * nx, 1);
    for (let j = 0; j < ny; j++) { const a = j * nx; for (let i = 0; i < nx; i++) f[a + i] -= phi[a + i] - phi[a + (i ? i - 1 : nx - 1)]; }
    for (let c = nx; c < C; c++) f[U + c] -= phi[c] - phi[c - nx];
    for (let i = 0; i < nx; i++) f[U + i] = f[U + C + i] = 0;
    if (p) p.set(phi);
    return f;
  }
  /** Two real rows that were transformed as one, told apart: each in Hartley's form, real and imaginary part added (1), and put together again (-1). */
  function split(way) {
    for (let j = 0; j < ny; j += 2) {
      const p = j * nx, q = p + nx;
      for (let k = 0; k <= nx / 2; k++) {
        const m = (nx - k) % nx, a = phi[p + k], b = phi[q + k], c = phi[p + m], e = phi[q + m];
        if (way > 0) {
          // X = (Z + Z*)/2, Y = (Z - Z*)/2i; the Hartley numbers are Re - Im
          const xr = 0.5 * (a + c), xi = 0.5 * (b - e), yr = 0.5 * (b + e), yi = 0.5 * (c - a);
          phi[p + k] = xr - xi; phi[p + m] = xr + xi; phi[q + k] = yr - yi; phi[q + m] = yr + yi;
        } else {
          const xr = 0.5 * (a + c), xi = 0.5 * (c - a), yr = 0.5 * (b + e), yi = 0.5 * (e - b);
          phi[p + k] = xr - yi; phi[q + k] = xi + yr; phi[p + m] = xr + yi; phi[q + m] = yr - xi;
        }
      }
    }
  }

  // What the flow is between the places where it is kept: x and y in cells, from the first of them. (`high`: how many rows there are.)
  const mask = nx - 1, hold = (x, a, b) => (x < a ? a : x > b ? b : x);
  function near(f, at, high, x, y) {
    if (y < 0) y = 0; else if (y > high - 1) y = high - 1;
    const l = Math.floor(x), a = x - l, i = l & mask, i1 = (i + 1) & mask, j = y < high - 2 ? y | 0 : high - 2, b = y - j, c = at + j * nx, e = c + nx;
    return (1 - b) * (f[c + i] + a * (f[c + i1] - f[c + i])) + b * (f[e + i] + a * (f[e + i1] - f[e + i]));
  }
  const uAt = (f, x, y) => near(f, 0, ny, x / d + 0.5 * nx, y / d + 0.5 * ny - 0.5), vAt = (f, x, y) => near(f, U, ny + 1, x / d + 0.5 * nx - 0.5, y / d + 0.5 * ny);
  /** The same by a cubic (Catmull and Rom's), held between the four numbers about the place: so what is carried keeps its fine parts. */
  function cubic(f, at, high, x, y) {
    if (y < 0) y = 0; else if (y > high - 1) y = high - 1;
    const l = Math.floor(x), a = x - l, i = l & mask, im = (i - 1) & mask, i1 = (i + 1) & mask, i2 = (i + 2) & mask, j = y < high - 2 ? y | 0 : high - 2, b = y - j;
    const c = at + j * nx, c0 = j > 0 ? c - nx : c, c2 = c + nx, c3 = j < high - 2 ? c2 + nx : c2;
    const a0 = a * (-0.5 + a * (1 - 0.5 * a)), a1 = 1 + a * a * (-2.5 + 1.5 * a), a2 = a * (0.5 + a * (2 - 1.5 * a)), a3 = a * a * (-0.5 + 0.5 * a);
    const b0 = b * (-0.5 + b * (1 - 0.5 * b)), b1 = 1 + b * b * (-2.5 + 1.5 * b), b2 = b * (0.5 + b * (2 - 1.5 * b)), b3 = b * b * (-0.5 + 0.5 * b);
    const p = f[c + i], q = f[c + i1], r = f[c2 + i], s = f[c2 + i1];
    const z = b0 * (a0 * f[c0 + im] + a1 * f[c0 + i] + a2 * f[c0 + i1] + a3 * f[c0 + i2]) + b1 * (a0 * f[c + im] + a1 * p + a2 * q + a3 * f[c + i2])
      + b2 * (a0 * f[c2 + im] + a1 * r + a2 * s + a3 * f[c2 + i2]) + b3 * (a0 * f[c3 + im] + a1 * f[c3 + i] + a2 * f[c3 + i1] + a3 * f[c3 + i2]);
    if (free) return z;
    const low = Math.min(p < q ? p : q, r < s ? r : s), most = Math.max(p > q ? p : q, r > s ? r : s);
    return z < low ? low : z > most ? most : z;
  }

  /**
   * Carrying: every number of the flow f comes from where the wind has brought it from in dt seconds. The way is found in two halves: the
   * wind at the place says where the middle of the way is, and the wind there says how long it is.
   */
  function carry(f, wind, dt, out) {
    const k = dt / d, half = 0.5 * k;
    for (let j = 0; j < ny; j++) { // the upright sides: each stands at (i, j + 1/2), in cells
      const a = j * nx, b = U + a;
      for (let i = 0; i < nx; i++) {
        const im = i ? i - 1 : nx - 1, u = wind[a + i], v = 0.25 * (wind[b + i] + wind[b + nx + i] + wind[b + im] + wind[b + nx + im]), x = i - half * u, y = j - half * v; // (y: from the row's middle)
        out[a + i] = cubic(f, 0, ny, i - k * near(wind, 0, ny, x, y), j - k * near(wind, U, ny + 1, x - 0.5, y + 0.5));
      }
    }
    for (let j = 1; j < ny; j++) { // the level ones: at (i + 1/2, j)
      const a = j * nx, b = U + a;
      for (let i = 0; i < nx; i++) {
        const i1 = i + 1 < nx ? i + 1 : 0, v = wind[b + i], u = 0.25 * (wind[a + i] + wind[a + i1] + wind[a - nx + i] + wind[a - nx + i1]), x = i - half * u, y = j - half * v;
        out[b + i] = cubic(f, U, ny + 1, i - k * near(wind, 0, ny, x + 0.5, y - 0.5), j - k * near(wind, U, ny + 1, x, y));
      }
    }
    for (let i = 0; i < nx; i++) out[U + i] = out[U + C + i] = 0;
    return out;
  }

  /** Spreading (viscosity): each number goes a part of the way to the mean of its four neighbours. */
  const was = F();
  function spread(f, k) {
    if (!k) return f;
    was.set(f);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * nx, c = a + i; f[c] += k * (was[a + (i ? i - 1 : nx - 1)] + was[a + (i + 1 < nx ? i + 1 : 0)] + was[j > 0 ? c - nx : c] + was[j < ny - 1 ? c + nx : c] - 4 * was[c]); }
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) { const a = U + j * nx, c = a + i; f[c] += k * (was[a + (i ? i - 1 : nx - 1)] + was[a + (i + 1 < nx ? i + 1 : 0)] + was[c - nx] + was[c + nx] - 4 * was[c]); }
    return f;
  }

  /** Rubbing (friction): every speed loses the same share of itself. */
  function rub(f, much) { const keep = Math.exp(-much); for (let i = 0; i < size; i++) f[i] *= keep; return f; }

  const round = (x) => x - w * Math.round(x / w);
  /** A push of so much speed, a soft spot at the nozzle { x, y, dx, dy, r }. */
  function push(f, { x, y, dx, dy, r }, much) {
    if (!much) return f;
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) {
      const X = round((i - 0.5 * nx) * d - x), Xc = round((i + 0.5 - 0.5 * nx) * d - x), Y = (j - 0.5 * ny) * d - y, Yc = Y + 0.5 * d;
      if (j < ny && X * X + Yc * Yc < 9 * r * r) f[j * nx + i] += much * dx * Math.exp(-(X * X + Yc * Yc) / (r * r));
      if (j > 0 && j < ny && Xc * Xc + Y * Y < 9 * r * r) f[U + j * nx + i] += much * dy * Math.exp(-(Xc * Xc + Y * Y) / (r * r));
    }
    return f;
  }

  /** What stands in the mirror when time runs the other way: the place x is −x there. A speed that is mirrored and turned round keeps its part along x, and turns its part along y. */
  function mirrorAndTurn(f, out) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out[j * nx + i] = f[j * nx + (i ? nx - i : 0)];
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) out[U + j * nx + i] = -f[U + j * nx + nx - 1 - i];
    return out;
  }
  const add = (a, b, out, k = 1) => { for (let i = 0; i < size; i++) out[i] = a[i] + k * b[i]; return out; };
  const norm2 = (f) => { let s = 0; for (let i = 0; i < size; i++) s += f[i] * f[i]; return s; };
  const apart2 = (a, b) => { let s = 0; for (let i = 0; i < size; i++) { const e = a[i] - b[i]; s += e * e; } return s; };
  return { nx, ny, w, h, d, size, U, F, press, parting, carry, rub, spread, push, mirrorAndTurn, add, norm2, apart2, uAt, vAt };
}

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
/** How hard a jet blows at the time t of the loop, 0 to 1: it comes up, holds and goes down, once in a period. { at, blow } in seconds. */
export const strength = ({ at, blow, rise = 0.12 }, t, T) => { const s = (((t - at) % T) + T) % T; return s >= blow ? 0 : smooth(s / rise) * smooth((blow - s) / rise); };

/** The jet at the time t of the loop: where it heads then, and its push, as a gain of speed in a second. (`speed`: what the push brings the stream to. A jet that swings has a `score` in place of it: [heading x, y, push] at even moments of the loop.) */
export function jetAt(jet, t, T) {
  if (!jet.score) return { ...jet, force: strength(jet, t, T) * jet.speed * jet.speed / (2 * jet.r) };
  const n = jet.score.length, s = ((((t / T) % 1) + 1) % 1) * n, i = Math.floor(s) % n, a = s - Math.floor(s), [p, q] = [jet.score[i], jet.score[(i + 1) % n]], [dx, dy, force] = p.map((v, k) => v + a * (q[k] - v));
  return { ...jet, dx, dy, force };
}

/**
 * The solve. `scene`: { T (seconds), N (steps in a period), tau (seconds: the clocks of the two sides add up to it), friction (a second), viscosity, jets: [{ x, y, dx, dy, r, speed, at, blow }] },
 * and for the figure that leaves a rule out: shares (false: the blown half is alone), squeezes (true: no pressure), also (jets that push and are not in the recording's mirror).
 * Runs the blown flow on, in the wind that it and its own recording in the mirror make together, until the recording repeats.
 */
export function createSolver(strip, scene) {
  const { T, N, tau, friction, viscosity, shares = true, squeezes = false, also = [] } = scene, jets = [...scene.jets, ...also], dt = T / N, m = Math.round((tau / T) * N);
  const { F, push, spread, press, mirrorAndTurn, add, carry, rub, d } = strip, recording = Array.from({ length: N }, F), caught = F(), wind = F(), slot = (i) => ((i % N) + N) % N, jetsAt = (t) => jets.map((jet) => jetAt(jet, t, T));
  let blown = F(), next = F(), n = 0, moved = 0, whole = 0;
  const rounds = [];                                                   // (how much the recording still changed in each round)

  // step:
  function step() {
    const now = slot(n), mirrored = slot(m - 1 - n);                   // now, and the mirrored moment (m: a mirror's delay)

    for (const jet of jetsAt((n + 0.5) * dt)) push(blown, jet, jet.force * dt);
    spread(blown, (viscosity * dt) / d ** 2);
    if (!squeezes) press(blown);                                       // no squeezing: as much flows into every cell as out of it
    note(blown, recording[now]);
    recording[now].set(blown);
    if (shares) mirrorAndTurn(recording[mirrored], caught);            // left for right, and every arrow turned round
    add(blown, caught, wind);
    carry(blown, wind, dt, next);
    rub(next, friction * dt);

    [blown, next] = [next, blown];
    n++;
  }
  // :step

  /** How much a step of the recording changes, for the sum over the round. */
  function note(now, before) { if (n % N === 0) moved = whole = 0; moved += strip.apart2(now, before); whole += strip.norm2(now); if (n % N === N - 1) rounds.push(Math.sqrt(moved / Math.max(1e-30, whole))); }
  return { step, film: recording, rounds, dt, m, slot, get n() { return n; } };
}
/** The wind of the whole loop, from its recording. */
export function windsOf(strip, film, m, shares = true) {
  const N = film.length, slot = (i) => ((i % N) + N) % N, c = strip.F();
  return film.map((b, n) => (shares ? strip.add(b, strip.mirrorAndTurn(film[slot(m - 1 - n)], c), strip.F()) : b.slice()));
}
