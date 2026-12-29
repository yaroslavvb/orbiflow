// bounce-search.mjs — look for a start from which hard balls, left to themselves, make the film of the tutorial's box:
// the red ones stand in a triangle at the start and scatter, the blue ones come from all over and stand in one at the end.
//
//   node tenet/lab/bounce-search.mjs [--n 10] [--r 0.05] [--T 6] [--speed 0.4] [--seed 1] [--secs 50] [--each 20]
//
// The film is sought among those with a symmetry: turned half round, played backward and with the colours changed over, it is the same
// film. The law has that symmetry, so a state that has it in the middle of the film has such a film round it. Then only
// the red triangle has to be hit, and only from the middle back to the start: the blue one at the end comes with it.
//
// The film is built pair by pair, a red ball and its blue partner. A new pair first weighs nothing: the red ball leaves its place in
// the triangle at some speed and bounces off all the others, who do not notice. Then the weight of the pair grows to that of the
// others. They begin to feel its knocks, and miss their places a little; after each step the state in the middle is mended
// (Newton's rule, the least change of the film that does it) until everyone is in place again.
// What comes out is a start for bounce.js, whose balls all weigh the same and know nothing of this.
import { run } from '../tutorial/bounce.js';

export const HALF = [1, 0.575];
export function dice(seed) { // mulberry32, and a normal number from it
  const u = () => { seed = (seed + 0x6d2b79f5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  return { u, g: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}
/** The triangle ▶ of n balls on the left, flat side to the wall. */
export function triangle(n, r, pitch = 2.3 * r, mid = -0.62) {
  const rows = Math.round((Math.sqrt(8 * n + 1) - 1) / 2), out = [], left = mid - ((rows - 1) * pitch * Math.sqrt(3)) / 4;
  for (let c = 0; c < rows; c++) for (let j = 0; j < rows - c; j++) out.push([left + (c * pitch * Math.sqrt(3)) / 2, (j - (rows - c - 1) / 2) * pitch]);
  return out;
}
const flip = (v) => Float64Array.from(v, (a) => -a);

/** Run, and carry along what a small change does: `D` has a row for each of x and then v, and a column for each thing that may change;
 *  it begins as `D`, or with a column for each number of the start. */
export function follow({ D, ...o }) {
  const { mass } = o, M = o.x.length, was = new Float64Array(M / 2);
  if (!D) { D = new Float64Array(4 * M * M); for (let i = 0; i < 2 * M; i++) D[i * 2 * M + i] = 1; }
  const W = D.length / (2 * M);
  const fly = (i, t) => { const dt = t - was[i]; was[i] = t; for (let k = 2 * i; k < 2 * i + 2; k++) for (let c = 0, a = k * W, b = (M + k) * W; c < W; c++) D[a + c] += dt * D[b + c]; };
  const each = (t, i, j, x, v) => {
    fly(i, t);
    if (j < 0) { const k = 2 * i - 1 - j; for (let c = 0; c < W; c++) { D[k * W + c] *= -1; D[(M + k) * W + c] *= -1; } return; }
    fly(j, t);
    const qx = x[2 * i] - x[2 * j], qy = x[2 * i + 1] - x[2 * j + 1], d = Math.sqrt(qx * qx + qy * qy), nx = qx / d, ny = qy / d;
    const px = v[2 * i] - v[2 * j], py = v[2 * i + 1] - v[2 * j + 1], pn = px * nx + py * ny, f = mass ? (2 * mass[j]) / (mass[i] + mass[j]) : 1, g = 2 - f;
    const a = 2 * i * W, a1 = a + W, b = 2 * j * W, b1 = b + W, h = M * W;
    for (let c = 0; c < W; c++) {
      const ex = D[a + c] - D[b + c], ey = D[a1 + c] - D[b1 + c], fx = D[h + a + c] - D[h + b + c], fy = D[h + a1 + c] - D[h + b1 + c];
      const tau = -(ex * nx + ey * ny) / pn, mx = (ex + px * tau) / d, my = (ey + py * tau) / d;
      const s = fx * nx + fy * ny + px * mx + py * my, gx = s * nx + pn * mx, gy = s * ny + pn * my, qx = pn * nx * tau, qy = pn * ny * tau;
      D[a + c] += f * qx; D[a1 + c] += f * qy; D[b + c] -= g * qx; D[b1 + c] -= g * qy;
      D[h + a + c] -= f * gx; D[h + a1 + c] -= f * gy; D[h + b + c] += g * gx; D[h + b1 + c] += g * gy;
    }
  };
  const end = run({ ...o, each, most: 4000 });
  for (let i = 0; i < M / 2; i++) fly(i, o.T);
  return { ...end, D };
}

/** The triangle L with L Lᵀ = A for a symmetric positive A (n × n), in its place; false where A is not. */
function cholesky(A, n) {
  for (let i = 0; i < n; i++) for (let j = 0, a = i * n; j <= i; j++) {
    const b = j * n; let s = A[a + j]; for (let k = 0; k < j; k++) s -= A[a + k] * A[b + k];
    if (i !== j) A[a + j] = s / A[b + j]; else if (s > 0) A[a + i] = Math.sqrt(s); else return false;
  }
  return true;
}
const down = (L, b, n) => { for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * b[k]; b[i] = s / L[i * n + i]; } return b; }; // L y = b
const up = (L, b, n) => { for (let i = n - 1; i >= 0; i--) { const z = (b[i] /= L[i * n + i]); for (let k = 0; k < i; k++) b[k] -= L[i * n + k] * z; } return b; }; // Lᵀ y = b

/** A film: `y` is x and then v of the red balls at the middle. The blue partner of a ball at x is then at −x and has the same speed. Red ball k belongs at `home[k]` at the start. */
class Film {
  constructor({ r, T }) { Object.assign(this, { r, T, y: new Float64Array(0), home: [], mass: [] }); }
  /** Everyone's state at the start, from the middle's y, by running backward; with `slope` also what each number of y does to it. */
  back(y, slope) {
    const M = y.length / 2, W = 2 * M, x = y.slice(0, M), v = flip(y.slice(M)), o = { x: Float64Array.from([...x, ...flip(x)]), v: Float64Array.from([...v, ...v]), T: this.T / 2, r: this.r, half: HALF, mass: [...this.mass, ...this.mass], most: 3000 };
    if (!slope) return run(o);
    const D = new Float64Array(4 * M * W); // x of red, x of blue, v (backward) of red, v of blue
    for (let i = 0; i < M; i++) { D[i * W + i] = 1; D[(M + i) * W + i] = -1; D[(2 * M + i) * W + M + i] = D[(3 * M + i) * W + M + i] = -1; }
    return follow({ ...o, D });
  }
  /** How far the red balls are from home at the start. */
  miss(y, slope) {
    const M = y.length / 2, A = this.back(y, slope); if (!A.whole) return null;
    const res = Float64Array.from({ length: M }, (_, k) => A.x[k] - this.home[k >> 1][k & 1]);
    return { res, most: res.reduce((q, e) => Math.max(q, Math.abs(e)), 0), J: A.D, A };
  }
  /** How much a change of y changes the film: the shifts of all balls at its middle and its start, squared and added up, a speed counting
   *  by what it does in half a second. Measured in the middle alone, a mend too small to see there would throw everyone about at the ends. */
  size({ J: D }, M) {
    const W = 2 * M, G = new Float64Array(W * W);
    for (let i = 0; i < W; i++) G[i * W + i] = i < M ? 1 : 0.25;
    for (let k = 0; k < 4 * M; k++) for (let i = 0, a = k * W, f = k < 2 * M ? 1 : 0.25; i < W; i++) { const z = f * D[a + i]; if (z) for (let j = 0, o = i * W; j <= i; j++) G[o + j] += z * D[a + j]; }
    return cholesky(G, W) ? G : null;
  }
  /** The least change of the film, as one of y, that moves the red balls by −`res` at the start. */
  step(m, res) {
    const M = res.length, W = 2 * M, L = (m.L ??= this.size(m, M)); if (!L) return null;
    const P = m.P ??= Array.from({ length: M }, (_, i) => down(L, m.J.slice(i * W, i * W + W), W)), S = new Float64Array(M * M), b = Float64Array.from(res, (e) => -e), d = new Float64Array(W);
    for (let i = 0; i < M; i++) { for (let j = 0; j <= i; j++) { let q = 0; for (let c = 0, a = P[i], e = P[j]; c < W; c++) q += a[c] * e[c]; S[i * M + j] = q; } S[i * M + i] *= 1 + 1e-13; }
    if (!cholesky(S, M)) return null;
    down(S, b, M); m.far = Math.sqrt(b.reduce((q, z) => q + z * z, 0)); up(S, b, M); // m.far: by how much, in the sense of size()
    for (let i = 0; i < M; i++) for (let c = 0; c < W; c++) d[c] += P[i][c] * b[i];
    return up(L, d, W);
  }
  /** Mend y until the miss is under `tol`; null where it does not come. */
  mend(y, tol = 1e-9, rounds = 12) {
    let m = this.miss(y, true);
    for (let k = 0; m && k < rounds; k++) {
      if (m.most < tol) return y;
      const step = this.step(m, m.res); if (!step) return null;
      let next = null;
      for (let f = 1; f > 0.05; f /= 2) { const z = y.map((a, c) => a + f * step[c]); if (this.clash(z)) continue; const q = this.miss(z); if (q && q.most < m.most * (1 - f / 4)) { next = z; break; } }
      if (!next) return null;
      y = next; m = this.miss(y, true);
    }
    return m && m.most < tol ? y : null;
  }
  /** Another film near this one: a throw that shifts the balls by about `far` and leaves everyone at home, then mended. */
  kick(y, g, far) {
    const M = y.length / 2, W = 2 * M, m = this.miss(y, true); if (!m || !(m.L = this.size(m, M))) return null;
    const d = up(m.L, Float64Array.from({ length: W }, g), W), res = new Float64Array(M);
    for (let i = 0; i < M; i++) for (let c = 0; c < W; c++) res[i] += m.J[i * W + c] * d[c];
    const back = this.step(m, res); if (!back) return null;
    const z = y.map((a, c) => a + far * (d[c] + back[c]));
    return this.clash(z) ? null : this.mend(z);
  }
  /** Whether two balls overlap in the middle, or one is in a wall. */
  clash(y) {
    const M = y.length / 2, near = (a, b) => a * a + b * b < 4 * this.r * this.r * (1 - 1e-13);
    for (let i = 0; i < M; i++) if (Math.abs(y[i]) > HALF[i & 1] - this.r + 1e-13) return true;
    for (let i = 0; i < M; i += 2) for (let j = 0; j <= i; j += 2) if ((i !== j && near(y[i] - y[j], y[i + 1] - y[j + 1])) || near(y[i] + y[j], y[i + 1] + y[j + 1])) return true;
    return false;
  }
  /** Whether the blue balls leave the red triangle's places free at the start. */
  free(x, sites) { for (let k = x.length / 2; k < x.length; k += 2) if (sites.some(([a, b]) => Math.hypot(x[k] - a, x[k + 1] - b) < 2.1 * this.r)) return false; return true; }
}

/** The speed of the quickest ball of a state. */
const quick = (y) => { let q = 0; for (let k = y.length / 2; k < y.length; k += 2) q = Math.max(q, Math.hypot(y[k], y[k + 1])); return q; };

/** Build a film of n red and n blue balls. `until` is a time to give up at. */
export function build({ n, r, T, speed, seed, until = Infinity, say = () => {} }) {
  const { u, g } = dice(seed), sites = triangle(n, r), film = new Film({ n, r, T }), past = [], W = 1e-4; // past: the films of fewer balls that led here
  let vain = 0, top = 0;
  const add = (home, mass) => { film.home.push(home); film.mass.push(mass); }, cut = (k) => { film.home.length = film.mass.length = k; };
  /** A red ball thrown from its home to the middle among the others, whom it does not move, for it weighs nothing yet. */
  const toss = (k, x, v) => {
    const open = sites.filter((h) => !film.home.includes(h)), home = open[Math.floor(u() * open.length)], a = 2 * Math.PI * u(), fast = speed * (0.6 + 0.8 * u());
    const weights = [...film.mass, ...film.mass, 1e-9], M = 2 * k, y = film.y;
    const from = run({ x: [...x, ...home], v: [...v, fast * Math.cos(a), fast * Math.sin(a)], T: T / 2, r, half: HALF, mass: weights, most: 3000 });
    if (!from.whole) return null;
    const y0 = Float64Array.from([...y.slice(0, M), from.x[2 * M], from.x[2 * M + 1], ...y.slice(M), from.v[2 * M], from.v[2 * M + 1]]);
    if (quick(y0) > 2.5 * speed || film.clash(y0)) return null; // between two heavy ones a light ball is hit faster and faster
    add(home, W); // how far would the film have to shift for it, if things went on as they begin?
    const m = film.miss(y0, true), good = m && m.most < 0.05 && film.free(m.A.x, sites) && (k < 2 || m.A.hits.some(([, i, j]) => (i === k || j === k) && j >= 0 && i <= k !== j <= k)) && film.step(m, m.res);
    cut(k);
    return good ? { y0, home, far: m.far / W } : null;
  };
  for (let k = 0; k < n;) {
    const S = film.back(film.y), v = flip(S.v), found = [];
    for (let q = 0; q < 150 && found.length < 12; q++) { const t = toss(k, S.x, v); if (t) found.push(t); }
    found.sort((a, b) => a.far - b.far);
    let won = false;
    for (const { y0, home, far: hard } of found.slice(0, 4)) {
      if (Date.now() > until) return { film, got: top };
      add(home, 1e-9);
      let y = y0, w = 0, grow = 30, far = 0.003, kicks = 0;
      while (w < 1 && kicks < 16 && Date.now() < until) {
        const to = Math.min(1, w ? w * grow : Math.min(1, 0.02 / hard)); film.mass[k] = to;
        const good = film.mend(y);
        if (good) { y = good; w = to; grow = Math.min(30, grow ** 1.5); continue; }
        if (!w) break;
        film.mass[k] = w; grow = Math.max(1.05, grow ** 0.4);
        if (grow < 1.3) for (let q = 0; q < 4; q++) { const z = film.kick(y, g, far); kicks++; if (z) { y = z; far = Math.min(0.1, far * 1.5); } else far = Math.max(1e-7, far / 2); }
      }
      if (w === 1 && quick(y) < 2.5 * speed && film.free(film.back(y).x, sites)) { past.push(film.y); film.y = y; won = true; break; }
      cut(k);
    }
    if (won) { k++; vain = 0; if (k > top) { top = k; say(k); } } else if (++vain > 2) { // no way on from here: take out the last few
      k -= Math.min(k, 1 + Math.floor(u() * u() * 4)); vain = 0;
      film.y = past[k] ?? film.y; past.length = k; cut(k);
    }
  }
  for (const tol of [1e-11, 1e-12, 1e-13, 1e-14]) film.y = film.mend(film.y, tol) ?? film.y; // as near as the digits allow, for what is left grows on the way to the end
  return { film, got: n };
}

/** A film as its start: red first and then blue, and the numbers by which one is set beside another. */
export function start(film) {
  const { r, T, y, home } = film, n = home.length, A = film.back(y), order = [...home.keys()].sort((a, b) => home[a][0] - home[b][0] || home[a][1] - home[b][1]);
  const pick = (z, f) => [0, n].flatMap((o) => order.flatMap((i) => [f * z[2 * (o + i)], f * z[2 * (o + i) + 1]]));
  const x = pick(A.x, 1), v = pick(A.v, -1); order.forEach((i, k) => { [x[2 * k], x[2 * k + 1]] = home[i]; });
  return { n, r, T, ...describe({ n, r, T, x, v }), x, v };
}
/** `off`: how far the blue balls are from the red places turned half round, at the end. `grow`: how many times larger an error may get on the way. */
export function describe({ n, r, T, x, v }) {
  const { hits, D, x: last } = follow({ x, v, T, r, half: HALF }), N = 2 * n, each = new Array(N).fill(0), other = new Array(N).fill(0), speeds = Array.from({ length: N }, (_, i) => Math.hypot(v[2 * i], v[2 * i + 1]));
  let grow = 0, cross = 0, balls = 0, off = 0;
  for (const z of D) grow = Math.max(grow, Math.abs(z));
  for (const [, i, j] of hits) if (j >= 0) { balls++; each[i]++; each[j]++; if (i < n !== j < n) { cross++; other[i]++; other[j]++; } }
  for (let k = 0; k < 2 * n; k++) off = Math.max(off, Math.abs(last[2 * n + k] + x[k]));
  return { walls: hits.length - balls, balls, cross, least: Math.min(...each), none: other.filter((k) => !k).length, grow, off, fast: Math.max(...speeds), slow: Math.min(...speeds) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name, d) => { const k = process.argv.indexOf(`--${name}`); return k < 0 ? d : +process.argv[k + 1]; };
  const n = arg('n', 10), r = arg('r', 0.05), T = arg('T', 6), speed = arg('speed', 0.4), t0 = Date.now(), until = t0 + 1000 * arg('secs', 50), seconds = () => ((Date.now() - t0) / 1000).toFixed(1);
  for (let seed = arg('seed', 1); Date.now() < until; seed++) {
    const steps = [], { film, got } = build({ n, r, T, speed, seed, until: Math.min(until, Date.now() + 1000 * arg('each', 20)), say: (k) => steps.push(`${k}@${seconds()}`) });
    console.error(`n ${n} r ${r} seed ${seed}: ${got} of ${n} pairs, ${seconds()} s; ${steps.join(' ')}`);
    if (got === n) console.log(JSON.stringify({ seed, speed, ...start(film) }));
  }
}
