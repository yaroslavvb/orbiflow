// bounce-search.mjs — look for a start from which hard balls, left to themselves, make the film of the tutorial's box:
// the red ones stand in a triangle at the start and scatter, the blue ones come from all over and stand in one at the end.
//
//   node tenet/lab/bounce-search.mjs [--n 10] [--r 0.05] [--T 6] [--speed 0.4] [--seed 1] [--secs 50] [--each 60]
//
// The film is sought among those with a symmetry: turned half round, played backward and with the colours changed over, it is the same
// film. The law has that symmetry, so a state that has it in the middle of the film has such a film round it. Then only
// the red triangle has to be hit, and only from the middle back to the start: the blue one at the end comes with it.
//
// The film is built pair by pair, a red ball and its blue partner. Of many throws of a new ball those are taken that spoil the film of the
// others least, and then the film is mended: annealed, all balls at once, until everyone is so near its place that Newton's rule does the
// rest. Every film on the way obeys the law; only the triangle is not quite one until the end.
// What comes out is a start for bounce.js.
//
// Six pairs take some tenths of a second on one core, ten about seven seconds, fifteen a minute or more, and most tries at fifteen fail. What was tried before:
// ../README.md, "How the balls were found".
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
 *  it begins as `D`, or with a column for each number of the start. Where two balls only graze, that change has no bound: `soft` counts a graze as a knock at
 *  least so square (the sine of the angle), for a guess at how far one may step. */
export function follow({ D, soft = 0, ...o }) {
  const M = o.x.length, was = new Float64Array(M / 2);
  if (!D) { D = new Float64Array(4 * M * M); for (let i = 0; i < 2 * M; i++) D[i * 2 * M + i] = 1; }
  const W = D.length / (2 * M);
  const fly = (i, t) => { const dt = t - was[i]; was[i] = t; for (let k = 2 * i; k < 2 * i + 2; k++) for (let c = 0, a = k * W, b = (M + k) * W; c < W; c++) D[a + c] += dt * D[b + c]; };
  const each = (t, i, j, x, v) => {
    fly(i, t);
    if (j < 0) { const k = 2 * i - 1 - j; for (let c = 0; c < W; c++) { D[k * W + c] *= -1; D[(M + k) * W + c] *= -1; } return; }
    fly(j, t);
    const qx = x[2 * i] - x[2 * j], qy = x[2 * i + 1] - x[2 * j + 1], d = Math.sqrt(qx * qx + qy * qy), nx = qx / d, ny = qy / d;
    const px = v[2 * i] - v[2 * j], py = v[2 * i + 1] - v[2 * j + 1], pn = px * nx + py * ny, square = Math.min(pn, -soft * Math.sqrt(px * px + py * py));
    const a = 2 * i * W, a1 = a + W, b = 2 * j * W, b1 = b + W, h = M * W;
    for (let c = 0; c < W; c++) {
      const ex = D[a + c] - D[b + c], ey = D[a1 + c] - D[b1 + c], fx = D[h + a + c] - D[h + b + c], fy = D[h + a1 + c] - D[h + b1 + c];
      const tau = -(ex * nx + ey * ny) / square, mx = (ex + px * tau) / d, my = (ey + py * tau) / d;
      const s = fx * nx + fy * ny + px * mx + py * my, gx = s * nx + pn * mx, gy = s * ny + pn * my, qx = pn * nx * tau, qy = pn * ny * tau;
      D[a + c] += qx; D[a1 + c] += qy; D[b + c] -= qx; D[b1 + c] -= qy;
      D[h + a + c] -= gx; D[h + a1 + c] -= gy; D[h + b + c] += gx; D[h + b1 + c] += gy;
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

/** The films of balls of radius r: a film is `y`, x and then v of its red balls at the middle, and `home`, where each belongs at the start. The blue partner
 *  of a ball at x is then at −x and has the same speed. */
function films({ r, T, speed, sites, u, g, until }) {
  const mid = sites.reduce((a, s) => a + s[0], 0) / sites.length;
  /** Everyone at the start, from the middle, by running backward; with `soft` also what each number of y does to it. */
  const back = (y, soft) => {
    const M = y.length / 2, W = 2 * M, x = y.slice(0, M), v = flip(y.slice(M)), o = { x: Float64Array.from([...x, ...flip(x)]), v: Float64Array.from([...v, ...v]), T: T / 2, r, half: HALF, most: 2000 };
    if (soft === undefined) return run(o);
    const D = new Float64Array(4 * M * W); // x of red, x of blue, v (backward) of red, v of blue
    for (let i = 0; i < M; i++) { D[i * W + i] = 1; D[(M + i) * W + i] = -1; D[(2 * M + i) * W + M + i] = D[(3 * M + i) * W + M + i] = -1; }
    return follow({ ...o, D, soft });
  };
  /** Whether two balls overlap in the middle, or one is in a wall. */
  const clash = (y) => {
    const M = y.length / 2, near = (a, b) => a * a + b * b < 4 * r * r;
    for (let i = 0; i < M; i++) if (Math.abs(y[i]) > HALF[i & 1] - r) return true;
    for (let i = 0; i < M; i += 2) for (let j = 0; j <= i; j += 2) if ((i !== j && near(y[i] - y[j], y[i + 1] - y[j + 1])) || near(y[i] + y[j], y[i + 1] + y[j + 1])) return true;
    return false;
  };
  /** What is wrong with a film at its start. `rows` are [which number, by how much]: a red ball is off its home (two change homes where that is
   *  shorter), or a blue one stands on a place of the triangle. `E` is the sum of the squares. */
  const look = (y, homes, soft) => {
    const A = back(y, soft), x = A.x, M = y.length / 2, rows = [], home = homes.slice(); if (!A.whole) return null;
    const way = (i, h) => (x[2 * i] - h[0]) ** 2 + (x[2 * i + 1] - h[1]) ** 2;
    for (let any = true; any;) { any = false; for (let i = 0; i < home.length; i++) for (let j = 0; j < i; j++) if (way(i, home[j]) + way(j, home[i]) < way(i, home[i]) + way(j, home[j]) - 1e-12) { [home[i], home[j]] = [home[j], home[i]]; any = true; } }
    for (let k = 0; k < M; k++) rows.push([k, x[k] - home[k >> 1][k & 1]]);
    for (let k = M; k < 2 * M; k += 2) {
      const gap = Math.min(...sites.map(([a, b]) => Math.hypot(x[k] - a, x[k + 1] - b))); if (gap >= 2.12 * r) continue;
      const p = x[k] - mid, q = x[k + 1], f = (2.2 * r - gap) / (Math.hypot(p, q) || 1e-9); rows.push([k, -p * f], [k + 1, -q * f]);
    }
    return { y, home, A, rows, E: rows.reduce((q, [, e]) => q + e * e, 0) };
  };
  /** Add f a aᵀ to H (its lower half), a being row k of D. */
  const add = (H, W, f, D, k = 0) => { for (let i = 0, a = k * W; i < W; i++) { const z = f * D[a + i]; if (z) for (let j = 0, o = i * W; j <= i; j++) H[o + j] += z * D[a + j]; } };
  /** How much a change of y changes the film, times f: the shifts of all balls at its middle and its start, squared and added up, a speed counting by what
   *  it does in half a second. Measured in the middle alone, a step too small to see there would throw everyone about at the start. */
  const size = (H, W, f, D) => { for (let i = 0; i < W; i++) H[i * W + i] += i < W / 2 ? f : f / 4; for (let k = 0; k < 2 * W; k++) add(H, W, k < W ? f : f / 4, D, k); };
  /** Newton's rule: the least change of the film that brings everyone home, again and again, to the last digits; null where it does not come. */
  const land = (y, home) => {
    const M = y.length / 2, W = 2 * M;
    for (let k = 0, m = look(y, home, 0); m && m.rows.length === M && k < 14; k++) {
      const { A: { D }, rows } = m, far = Math.max(...rows.map(([, e]) => Math.abs(e))), G = new Float64Array(W * W), S = new Float64Array(M * M), d = new Float64Array(W);
      if (far < 1e-12) return m;
      size(G, W, 1, D); if (!cholesky(G, W)) return null;
      const P = rows.map(([k]) => down(G, D.slice(k * W, k * W + W), W));
      for (let i = 0; i < M; i++) for (let j = 0; j <= i; j++) { let q = 0; for (let c = 0; c < W; c++) q += P[i][c] * P[j][c]; S[i * M + j] = q; }
      if (!cholesky(S, M)) return null;
      const b = up(S, down(S, Float64Array.from(rows, ([, e]) => -e), M), M); for (let i = 0; i < M; i++) for (let c = 0; c < W; c++) d[c] += P[i][c] * b[i];
      up(G, d, W);
      let next = null; for (let f = 1; f > 0.05 && !next; f /= 2) { const z = m.y.map((a, c) => a + f * d[c]), t = clash(z) ? null : look(z, m.home); if (t && t.E < m.E * (1 - f / 4)) next = t; }
      if (!next) return far < 1e-10 ? m : null;
      m = look(next.y, next.home, 0);
    }
    return null;
  };
  /** Anneal a film that is nearly right until Newton's rule can finish it; null after `most` throws. At the heat τ a ball may be about τ off its
   *  home. The whole film is shaken, so wide that some two in seven throws are taken (Metropolis), and pulled home a little; when it has settled, τ falls. The
   *  shaking is what gets it past the points where a knock comes or goes and a film that is only pulled stands still. The shape of a throw is
   *  that of the film's own play: wide where nothing much depends on it, narrow where much does. */
  const mend = (y, home, most) => {
    const M = y.length / 2, W = 2 * M, all = (M / 2) * speed * speed, STIFF = 100; // all: the energy the red balls should have, for else the film would rather cool down until nobody meets anybody
    const warm = (y) => { let q = 0; for (let k = M; k < W; k++) q += y[k] * y[k]; return q / all - 1; }, toll = (y) => (STIFF * warm(y) ** 2) / 2;
    let m = look(y, home, GRAZE), got = m && land(y, home), shift = 0.1 * r; if (!m || got) return got;
    let tau = Math.min(r, Math.max(0.1 * r, Math.sqrt(m.E / M))), low = m.E;
    for (let q = 0, since = 0; q < most && since < most / 2 && Date.now() < until; q++, since++) {
      if (!m.L || Math.abs(Math.log(m.shift / shift)) > 0.3) {
        const H = new Float64Array(W * W), { D } = m.A, l = Float64Array.from(m.y, (a, c) => (c < M ? 0 : (2 * a) / all)), pull = l.map((a) => -STIFF * warm(m.y) * a);
        size(H, W, 1 / (shift * shift), D); add(H, W, STIFF, l);
        for (const [k, e] of m.rows) { add(H, W, 1 / (tau * tau), D, k); for (let c = 0; c < W; c++) pull[c] -= (e / (tau * tau)) * D[k * W + c]; }
        if (!cholesky(H, W)) return null;
        m.L = H; m.shift = shift; m.pull = down(H, pull, W);
      }
      const z = up(m.L, m.pull.map((a) => a / 2 + g()), W).map((a, c) => a + m.y[c]), t = clash(z) ? null : look(z, m.home);
      if (!t || Math.log(1 - u()) >= (m.E - t.E) / (2 * tau * tau) + toll(m.y) - toll(z)) { shift = Math.max(1e-3 * r, 0.96 * shift); continue; }
      m = look(z, t.home, GRAZE); shift = Math.min(3 * r, 1.1 * shift);
      if (m.E < 1.3 * M * tau * tau) tau = Math.max(0.02 * r, 0.9 * tau);
      if (m.E < 0.8 * low) { low = m.E; since = 0; if ((got = land(m.y, m.home))) return got; }
    }
    return null;
  };
  return { back, clash, look, mend };
}
const GRAZE = 0.2;

/** Build a film of n red and n blue balls: give one that comes about, or one of fewer balls where the time was up. */
export function build({ n, r, T, speed, seed, until = Infinity, say = () => {}, throws = 300, best = 6, most = 400 }) {
  const { u, g } = dice(seed), sites = triangle(n, r), { back, clash, look, mend } = films({ r, T, speed, sites, u, g, until });
  const past = [{ y: new Float64Array(0), home: [], A: { x: [], v: [] } }]; let vain = 0, top = 0; // past: the films that led here, each a pair larger
  while (past.length <= n && Date.now() < until) {
    const now = past.at(-1), k = now.home.length, M = 2 * k, v = flip(now.A.v), open = sites.filter((h) => !now.home.includes(h)), found = [];
    for (let q = 0; q < throws; q++) { // a new red ball leaves its home among the others; then they are put back in the middle as if it had not touched them, and it is seen what that spoils
      const home = open[Math.floor(u() * open.length)], a = 2 * Math.PI * u(), fast = speed * (0.5 + u()), { x, v: w, whole } = run({ x: [...now.A.x, ...home], v: [...v, fast * Math.cos(a), fast * Math.sin(a)], T: T / 2, r, half: HALF, most: 2000 });
      const y = Float64Array.from([...now.y.slice(0, M), ...x.slice(2 * M), ...now.y.slice(M), ...w.slice(2 * M)]), t = whole && !clash(y) && look(y, [...now.home, home]), its = (i) => i === k || i === 2 * k + 1;
      if (t && (!k || t.A.hits.some(([, i, j]) => j >= 0 && i <= k !== j <= k && (its(i) || its(j))))) found.push(t); // it has to meet the other colour
    }
    let got = null; for (const t of found.sort((a, b) => a.E - b.E).slice(0, best)) if ((got = mend(t.y, t.home, most))) break;
    if (got) { got.A = back(got.y); past.push(got); vain = 0; if (past.length - 1 > top) say(top = past.length - 1); }
    else if (++vain > 3) { vain = 0; past.length = Math.max(1, past.length - 1 - Math.floor(u() * u() * 3)); } // no way on from here
  }
  const { y, home } = past.at(-1);
  return { film: { r, T, y, home, back }, got: past.length > n ? n : top };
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
    const steps = [], { film, got } = build({ n, r, T, speed, seed, until: Math.min(until, Date.now() + 1000 * arg('each', 60)), say: (k) => steps.push(`${k}@${seconds()}`) });
    console.error(`n ${n} r ${r} seed ${seed}: ${got} of ${n} pairs, ${seconds()} s; ${steps.join(' ')}`);
    if (got === n) console.log(JSON.stringify({ seed, speed, ...start(film) }));
  }
}
