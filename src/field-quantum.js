// field-quantum.js — Quantum, one of the Waves' equations (fields.js): standing states of the surface's own waves. Worked out on the processor, in small slices beside the pictures, once for each surface, law and size. (The others
// run on the card: field-gl.js.)
//
// A free wave on the surface is a sum of states that stand, −∇²B = k²B, each turning at a pace of its own, and over a wall a state does what the law says. The film has two of them, one that turns once in the page's period and one
// that turns twice (h = 1, 2) and has waves a little shorter:
//
//     ψ(x, t) = Σ_h a_h e^{2πi h t/T} B_h(x),     B_h(g x) = e^{2πi (c/n − h τ)} B_h(x),     with B_h(x) turned over first (its conjugate) where g turns time round.
//
// So an offset turns the h-th state by h times itself, a step of color turns either by an n-th of a round, and once the two are there the film needs no step at all.
//
// With the color in the phase, a mirror that swaps two colors makes ψ nothing all along it: a dark line on the edge of the tile, and his word of Wed 30 Dec 2026 is "I want to avoid the visible boundary that defines
// fundamental domain". So the states can have a part for each color as well (`tiles`: as many as there are colors, or families of them that a beat moves on: field-piece.js). The parts never act on one another, and a wall puts each in another's place:
//
//     B_{h, p(c)}(g x) = e^{−2πi h τ} B_{h, c}(x),     p: where the wall sends the colors.
//
// They are found by letting a few soft spots go as waves do, w_ss = ∇²w, and gathering what passes at the beat of k, under a window: what is left is a narrow band about k. (Chebyshev's filter; a step is one Laplacian.)
//
// What went wrong before it was so: a texel beyond a wall that is read from home by more than the plain way (four texels), or one that lies on a mirror that costs something and is stepped all the same, or one in the sharp tip of a
// center that turns the state, makes the film grow without end, on one grid in thirty. So the plain way is the steps' own, the cubic is the picture's alone, and the tips have a way of their own (`eyes`).
//
// Pure: no DOM, no WebGL (test/field-quantum.test.js).

import { homeOf, placeOf, pointOf, toMiddle, unitAt } from './field-piece.js';
import { apply3, invIso, mod, smoothstep } from './gl-math.js';
import { nowMs } from './browser.js';

const TAU = 2 * Math.PI;
/** So many times shorter are the waves of the second state. */
const SECOND = 1.2;
/** How wide the band about k is, as a part of k: half as strong half of that either side of it. A wide one has rings about every center and no more, a narrow one a lace that says nothing of them. */
const BAND = 0.1;
/** The step in time, in texels where they are smallest: past 0.866 the grid's own quickest wave would grow. */
const STEP = 0.84;
/** Texels to a wave where the chart's unit is longest; and with an open end, where the rings of a horn go on for ever, to the last ring that is told, and how many a side at the most. */
const FINE = 16, HORN = 170, MOST = 200;
/** So many texels are stepped in all, at the most, for up to two parts: about 10 ns each on a laptop of 2019. A piece that asks for more has a coarser grid. (Ten parts within the same had waves of three texels, and an edge at the walls.) */
const WORK = 6e6;
/** A texel no farther than this from its own home (in texels) lies on a mirror or on a center, as good as, and is the piece's own. */
const NEAR = 0.25;
/** How far beyond the walls the picture is filled, in texels: the soft reading of the display reaches two. */
const BESIDE = 3;

const bandOf = (P, wave) => Math.max(BAND, (wave / P.size) ** 2 / Math.PI);
/** The band under a window that is a quarter of a cosine, `steps` long, is as wide as that: 0.825 of what the bell of Hann asks for. */
const stepsFor = (k, dt, band) => Math.ceil((0.825 * TAU) / (band * 2 * Math.asin(Math.min(0.99, 0.5 * k * dt))));

/**
 * Whether states of so many parts keep the law. With a part for each color they keep any: every permutation, offset and reversal. With the color in the phase every copy's colors have to be on by a step round; and where its time
 * turns round, turned over and on by a step, for a phase that runs back runs back through the colors too (of one color or two that is the same).
 */
export const quantumKeeps = (P, tiles = 1) => tiles >= P.n || P.kinds.every(({ r, p }) => p.every((to, c) => to === mod(p[0] + (r ? -c : c), P.n)));

/** How wide the texels are to be in the chart for waves `wave` long (in the surface's measure), and so many parts. */
export function quantumGrid(P, { wave, tiles = 1 }) {
  const { kind, box, ways } = P, R = ways.reduce((a, r) => Math.max(a, r), 0), isOpen = kind === 'H' && P.hasIdeal, [least, most] = kind === 'E' ? [1, 1] : kind === 'S' ? [unitAt('S', R * R), 2] : [2, unitAt('H', R * R)];
  const area = ways.reduce((a, r) => a + r * r, 0) * (Math.PI / ways.length), k = TAU / wave;
  const work = (0.825 * TAU * (1 + 1 / SECOND) * tiles * area) / (bandOf(P, wave) * k * STEP * least);        // (texels times steps, for texels as wide as 1)
  return Math.max(isOpen ? Math.max(wave / HORN, Math.max(box[2] - box[0], box[3] - box[1]) / MOST) : wave / (FINE * most), Math.cbrt(work / (WORK * Math.max(1, tiles / 2))));
}

/** Numbers that look like chance and are the same every time: evenly between 0 and 1, and in a bell about 0. */
function chance(seed) {
  let t = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  const even = () => { t = (t + 0x6d2b79f5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  return { even, bell: () => Math.sqrt(-2 * Math.log(1 - even())) * Math.cos(TAU * even()) };
}

// ---- the horns of the cusps
//
// Up a cusp the waves stand in rings, and nothing else goes there: B = √y (a cos κ ln y + b sin κ ln y), κ² = k² − 1/4, at the height y (1 where a round is 1 long). So the ground ends in a mirror at the height `top`, which
// every wave comes back from, and what is above is told in one line. A state that has no slope there is a state of the whole horn. Where a round costs something there are no rings, for what goes round comes back turned: the
// state dies away, the higher the fewer parts of a round it is turned by.

/** How high the point x is up the cusp at t, the ideal point as long as its round of length 1 has it. */
const heightAt = (t, x) => 1 / Math.max(1e-12, x[2] * t[2] - x[0] * t[0] - x[1] * t[1]);
/** The point x, moved up the cusp until it is `by` times as high. */
function lifted(t, x, by) { const e = 1 / by, s = 0.5 * (by - e) * heightAt(t, x); return [e * x[0] + s * t[0], e * x[1] + s * t[1], e * x[2] + s * t[2]]; }
/** The point x, moved so many rounds about the cusp, at its own height. */
function rounded(t, x, by) {
  const n = Math.hypot(t[0], t[1]), m = [-t[0] / (2 * n * n), -t[1] / (2 * n * n), 1 / (2 * n)], e = [-t[1] / n, t[0] / n, 0], q = 1 / heightAt(t, x), c = x[0] * e[0] + x[1] * e[1] + by * q, was = c - by * q;
  const a = m[2] * x[2] - m[0] * x[0] - m[1] * x[1] + (c * c - was * was) / (2 * q);
  return [a * t[0] + q * m[0] + c * e[0], a * t[1] + q * m[1] + c * e[1], a * t[2] + q * m[2]];
}
/** So far down from its top a horn goes over from what the ground has there into the rings above. */
const OVER = 1.6;
/**
 * The cusps: { along, tips }. along: places round it at the height where the ground ends, eight to a round, until the copies come round as well: { x (at home), vi }. tips: the piece may have the cusp in several slivers, each with a tip
 * of its own, { tip, vi (of what kind the copy is that the sliver has there), top }. The top is where what is not alike all round it has died away, and no higher than where the second state's waves have five texels and a half.
 */
function hornsOf(P, sources, wave, dx) {
  return sources.filter((s) => s.tip).map(({ tip, x }) => {
    const { vi } = homeOf(P, x), tips = [];
    let rounds = 1;
    while (rounds < 48 && homeOf(P, rounded(tip, x, rounds)).vi !== vi) rounds++;
    const about = (y) => Array.from({ length: 8 * rounds }, (_, i) => homeOf(P, rounded(tip, lifted(tip, x, y / heightAt(tip, x)), i / 8 + 0.03), true));
    for (const h of about(heightAt(tip, x))) { const t = apply3(h.G, tip); if (!tips.some((q) => Math.hypot(q.tip[0] - t[0], q.tip[1] - t[1]) < 1e-6 * t[2])) tips.push({ tip: t, vi: h.vi }); }
    const most = 2 * ((1.15 * wave) / (TAU * SECOND * dx) - 1) * Math.min(...tips.map((t) => heightAt(t.tip, [0, 0, 1]))), top = Math.min(Math.max(1.5, (2.4 * rounds) / wave), Math.max(1.2, most));
    for (const t of tips) t.top = top;
    return { along: about(top), tips };
  });
}

/** How far about a center the grid is too coarse for a state that is turned there: so many texels for each part that the center is divided in, and twice as many at a corner of mirrors, a wedge half as wide. */
const EYE = 0.3;
/** Does a copy of that kind cost nothing? */
const isPlain = ({ t, r, p }) => !t && !r && p.every((to, c) => to === c);
/** So many places round the point x at so many radians from it: { at (the way there), h (as homeOf has it) }. In the chart that has x in its middle, where a turn about x is one: `far` in that chart's measure. */
function circleAbout(P, x, far, many) {
  const back = invIso(P.kind, toMiddle(P.kind, x));
  return Array.from({ length: many }, (_, i) => { const at = (TAU * (i + 0.5)) / many; return { at, h: homeOf(P, apply3(back, pointOf(P.kind, far * Math.cos(at), far * Math.sin(at)))) }; });
}
/** So many of them that every copy about a center is met, and more than once. */
const manyAbout = ({ order }) => 8 * (order < 99 ? Math.max(6, order) : 6);
/** The kinds of the copies that lie about a source, by their numbers. */
const kindsAbout = (P, s) => [...new Set(circleAbout(P, s.x, 5e-4 * (P.kind === 'E' ? 2 : 1) * P.size, manyAbout(s)).map(({ h }) => h.vi))];

// ---- the ground: the texels that are worked out, and where every other one is at home

/**
 * own[k]: is the texel worked out? unit[k]: how long the chart's unit is there. homeAt(k): { u, v, vi }, where it is at home, in texels from the first one's middle, and the kind of its copy; null off the plane. spans: the
 * ground line by line, from and to. horns. isOpenAt(a, b): has the piece no end that way out of its middle? A funnel is cut short there, by a mirror that every wave comes back from.
 * eyes: texels very near to a center, { k, about (the kinds of the copies that lie about it), rim }. The piece is a wedge there, a texel wide or less, and one reads itself from the other side of it, turned: so the film grew, by a fifth
 * a step at a cone of 5. What a state has there besides the part that the center does not turn is therefore told from a circle about it, `rim`, as a still field is told from its rim (Poisson): places as homeAt has them, each
 * for as much as `w`.
 */
function groundOf(P, G, sources, wave) {
  const { w: W, h: H, x0, y0, dx, map } = G, n = W * H, { kind, strip, rim, mul, N } = P, own = new Uint8Array(n), unit = new Float64Array(n).fill(1), homes = new Map();
  const horns = kind === 'H' ? hornsOf(P, sources, wave, dx) : [], tips = horns.flatMap((h) => h.tips);
  // (a funnel is followed until the second state's waves have five texels and a half; and all of a ball as far as the piece is told)
  const far = kind === 'S' ? 4 : 0.97, end = kind === 'S' ? far : Math.min(far, Math.sqrt(1 - 2 / Math.max(2.2, (1.15 * wave) / (TAU * SECOND * dx)))), ways = P.ways.length;
  // (and four texels to either side, for a wall that ends beside a funnel runs nearly that way)
  const aside = Math.ceil((4 * dx * ways) / (TAU * far)), open = new Uint8Array(ways);
  if (kind !== 'E') P.ways.forEach((r, i) => { if (r > far - 1e-6) for (let d = -aside; d <= aside; d++) open[mod(i + d, ways)] = 1; });
  const isOpenAt = (a, b) => open[Math.floor(mod(Math.atan2(b, a) / TAU, 1) * ways) % ways] === 1;
  const placeIn = (k) => { const i = k % W; return [x0 + (i + 0.5) * dx, y0 + ((k - i) / W + 0.5) * dx]; };
  function findHome(k) {
    let [a, b] = placeIn(k), vi = 0;
    if (map[4 * k + 3] > -0.5) { a = x0 + (map[4 * k] + 0.5) * dx; b = y0 + (map[4 * k + 1] + 0.5) * dx; vi = map[4 * k + 2]; } else {
      // (the grid's map leaves out what lies far beside the piece the way out of its middle, and that may be close to a wall that runs nearly that way)
      if (strip) b = b > strip.hi ? 2 * strip.hi - b : b < strip.lo ? 2 * strip.lo - b : b;
      if (rim) { const u = a - rim.x, v = b - rim.y, r = Math.hypot(u, v), f = r > rim.r ? (2 * rim.r - r) / r : 1; a = rim.x + f * u; b = rim.y + f * v; }
      const x = pointOf(kind, a, b);
      if (!x) return null;
      const h = homeOf(P, x);
      [a, b] = placeOf(kind, h.x); vi = h.vi;
    }
    const r = Math.hypot(a, b);
    if (r > end && isOpenAt(a, b)) { const f = (2 * end - r) / r; a *= f; b *= f; }
    if (tips.length) {
      const x = pointOf(kind, a, b), t = x && tips.find((q) => heightAt(q.tip, x) > q.top);
      if (t) { const h = homeOf(P, lifted(t.tip, x, (t.top / heightAt(t.tip, x)) ** 2)); [a, b] = placeOf(kind, h.x); vi = mul[vi * N + h.vi]; }
    }
    return { u: (a - x0) / dx - 0.5, v: (b - y0) / dx - 0.5, vi };
  }
  const homeAt = (k) => { let h = homes.get(k); if (h === undefined) homes.set(k, h = findHome(k)); return h; };
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
    const a = x0 + (i + 0.5) * dx, b = y0 + (j + 0.5) * dx, r2 = a * a + b * b;
    if (kind !== 'E') unit[k] = unitAt(kind, kind === 'H' ? Math.min(r2, 0.9995) : r2);
    if (!(map[4 * k + 3] > 0.5) || !i || !j || i > W - 2 || j > H - 2) continue;
    const x = tips.length ? pointOf(kind, a, b) : null;
    if (x && tips.some((q) => heightAt(q.tip, x) > q.top)) continue;
    if (r2 > end * end && isOpenAt(a, b)) continue;
    own[k] = 1;
  }
  const round = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1], near = [];
  for (let k = W; k < n - W; k++) if (own[k]) for (const d of round) if (!own[k + d]) near.push(k + d);
  for (const k of near) { const i = k % W, j = (k - i) / W, h = i && j && i < W - 1 && j < H - 1 ? homeAt(k) : null; if (h && isPlain(P.kinds[h.vi]) && Math.hypot(h.u - i, h.v - j) < NEAR) own[k] = 1; }
  const eyes = sources.filter((s) => (s.kind === 'cone' || s.kind === 'corner') && s.order > 2 && s.order < 99).flatMap((s) => {
    const about = kindsAbout(P, s), list = [];
    if (about.every((vi) => isPlain(P.kinds[vi]))) return list;
    // (all of it in the chart that has the center in its middle; a length `d` of the surface is so long there, from the middle on)
    const [a, b] = placeOf(kind, s.x), to = toMiddle(kind, s.x), texel = dx * unitAt(kind, a * a + b * b), out = (d) => (kind === 'E' ? d : kind === 'S' ? Math.tan(Math.min(1.2, 0.5 * d)) : Math.tanh(Math.min(2, 0.5 * d)));
    const far = Math.min(EYE * s.order * (s.kind === 'corner' ? 2 : 1), wave / texel), near = out(far * texel), wide = out((far + 1.5) * texel), i0 = Math.floor((a - x0) / dx - 0.5 - 2 * far), j0 = Math.floor((b - y0) / dx - 0.5 - 2 * far), many = manyAbout(s);
    const rim = circleAbout(P, s.x, wide, many).map(({ at, h }) => { const z = placeOf(kind, h.x); return { at, u: (z[0] - x0) / dx - 0.5, v: (z[1] - y0) / dx - 0.5, vi: h.vi }; });
    for (let j = Math.max(1, j0); j < Math.min(H - 1, j0 + 4 * far + 2); j++) for (let i = Math.max(1, i0); i < Math.min(W - 1, i0 + 4 * far + 2); i++) {
      const k = j * W + i, z = own[k] ? placeOf(kind, apply3(to, pointOf(kind, ...placeIn(k)))) : null;
      if (!z || Math.hypot(z[0], z[1]) >= near) continue;
      const r = Math.hypot(z[0], z[1]) / wide, at = Math.atan2(z[1], z[0]);
      list.push({ k, about, rim: rim.map(({ at: e, u, v, vi }) => ({ u, v, vi, w: (1 - r * r) / (1 - 2 * r * Math.cos(at - e) + r * r) / many })) });
    }
    return list;
  });
  const spans = [];
  for (let j = 1; j < H - 1; j++) for (let i = 1, from = -1; i < W; i++) { const k = j * W + i, is = i < W - 1 && own[k]; if (is && from < 0) from = k; else if (!is && from >= 0) { spans.push(from, k); from = -1; } }
  return { P, G, W, H, n, dx, own, unit, homeAt, placeIn, isOpenAt, horns, eyes, spans: Int32Array.from(spans), round };
}

const cubic = (t) => [(-t * (t - 1) * (t - 2)) / 6, ((t + 1) * (t - 1) * (t - 2)) / 2, (-(t + 1) * t * (t - 2)) / 2, ((t + 1) * t * (t - 1)) / 6];
/**
 * The texels beside the ground, ring by ring: { list, first (how many are in the first ring, which a step reads), spot (the place in the list of each texel, or -1), home }. And how the picture reads each: from the four by four
 * texels about its home, `from` the first of them on, by the weights X and Y; `self`: its own weight, where it is one of them.
 */
function besideOf({ W, H, n, own, spans, homeAt, round }) {
  const list = [], spot = new Int32Array(n).fill(-1), home = [];
  const ask = (k) => { if (own[k] || spot[k] >= 0) return; const h = homeAt(k); if (!h) return; spot[k] = list.length; list.push(k); home.push(h); };
  for (let q = 0; q < spans.length; q += 2) for (let k = spans[q]; k < spans[q + 1]; k++) for (const d of round) ask(k + d);
  const first = list.length;
  for (let z = 1, from = 0; z < BESIDE; z++) { const to = list.length; for (; from < to; from++) { const k = list[from], i = k % W, j = (k - i) / W; if (i && j && i < W - 1 && j < H - 1) for (const d of round) ask(k + d); } }
  const from = [], X = [], Y = [], self = [];
  // (a few more, in a corner that is narrower than a texel: the list grows as it is read)
  for (let z = 0; z < list.length; z++) {
    const { u, v } = home[z], i = Math.max(1, Math.min(W - 3, Math.floor(u))), j = Math.max(1, Math.min(H - 3, Math.floor(v))), o = (j - 1) * W + i - 1, x = cubic(u - i), y = cubic(v - j), d = list[z] - o, dj = Math.floor(d / W), di = d - dj * W;
    from.push(o); X.push(...x); Y.push(...y); self.push(dj >= 0 && dj < 4 && di < 4 ? x[di] * y[dj] : 0);
    if (z < 6000) for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) ask(o + b * W + a);
  }
  return { list, first, spot, home, from, X, Y, self };
}

// ---- over the walls

/** What a copy of each kind makes of a value of the h-th state at home: `from`, the part at home that each of the copy's parts is, and for each of those a matrix of its two numbers, [a, b, c, d]: some may come later than the others there (field-piece.js, `late`). */
const lawOf = (P, h, K) => P.kinds.map(({ t, r, p, late }) => {
  const from = Array.from({ length: K }, (_, j) => (K > 1 ? p.indexOf(j) : 0));
  return { from, T: from.map((part) => { const e = TAU * ((K > 1 ? 0 : p[0] / P.n) - h * (t + (late?.[part] ?? 0))), c = Math.cos(e), s = Math.sin(e); return r ? [c, s, s, -c] : [c, -s, s, c]; }) };
});

/**
 * What a step has to be told first, from the ground's own texels alone: { at, from, of, by }, the texel at[i] is the sum over from[i] ≤ e < from[i + 1] of the matrix by[4e …] times the value at of[e]. That is the eyes, and the
 * first ring beside the ground. A place is told from the four texels about it, the plain way; where some of those lie beyond a wall themselves, or are the very one that is told, the equations are solved (Gauss). The parts of a
 * state lie one after another, `n` texels each.
 */
function toldFrom({ W, n, own, eyes }, { list, first, spot, home }, law, K) {
  const L = list.length, order = [], place = new Int32Array(K * L).fill(-1), rows = [];
  const ask = (z) => { if (place[z] < 0) { place[z] = order.length; order.push(z); } return place[z]; };
  /** `by` times the value of the texel `key` more, or of the row that stands for one beside the ground: -1 less its number. */
  const add = (row, key, a, b, c, d) => { for (let i = 0; i < row.length; i += 5) if (row[i] === key) { row[i + 1] += a; row[i + 2] += b; row[i + 3] += c; row[i + 4] += d; return; } row.push(key, a, b, c, d); };
  /** The entry i taken out of a row: [a, b, c, d]. */
  const take = (row, i) => { const out = [row[i + 1], row[i + 2], row[i + 3], row[i + 4]], last = row.length - 5; for (let q = 0; q < 5; q++) row[i + q] = row[last + q]; row.length = last; return out; };
  /** So much of another row more. */
  const more = (row, other, [a, b, c, d]) => { for (let q = 0; q < other.length; q += 5) { const e = other[q + 1], f = other[q + 2], g = other[q + 3], h = other[q + 4]; add(row, other[q], a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h); } };
  /** `much` of the part `part` at a place { u, v, vi } more. */
  const read = (row, { u, v, vi }, part, much) => {
    const { T: Ts, from } = law[vi], T = Ts[part], q = from[part], a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
    for (let e = 0; e < 4; e++) { const w = much * (e & 1 ? f : 1 - f) * (e > 1 ? g : 1 - g), k = (b + (e >> 1)) * W + a + (e & 1); if (w > 1e-9 && (own[k] || spot[k] >= 0)) add(row, own[k] ? q * n + k : -1 - ask(q * L + spot[k]), w * T[0], w * T[1], w * T[2], w * T[3]); }
  };
  for (let c = 0; c < K; c++) for (let i = 0; i < first; i++) ask(c * L + i);
  const told = order.length;
  // (what of a state a center does not turn is the mean of what the copies about it make of it, a matrix for each two of its parts: none where that is all of it)
  const seen = eyes.flatMap(({ k, about, rim }) => {
    const still = Array.from({ length: K }, () => Array.from({ length: K }, () => [0, 0, 0, 0])), costs = about.map((vi) => law[vi]);
    for (const { T, from } of costs) for (let c = 0; c < K; c++) T[c].forEach((x, i) => { still[c][from[c]][i] += x / costs.length; });
    return still.every((l, c) => Math.abs(l[c][0] - 1) + Math.abs(l[c][3] - 1) < 1e-9) ? [] : [{ k, still, parts: still.map((_, c) => { const row = []; for (const q of rim) read(row, q, c, q.w); return row; }) }];
  });
  for (let z = 0; z < order.length; z++) { const i = order[z] % L, row = []; read(row, home[i], (order[z] - i) / L, 1); rows.push(row); }
  rows.forEach((row, z) => {
    for (let i = 0; i < row.length;) if (row[i] < 0 && -1 - row[i] < z) { more(row, rows[-1 - row[i]], take(row, i)); i = 0; } else i += 5;
    const i = row.indexOf(-1 - z);
    if (i < 0) return;
    const [p, q, r, s] = take(row, i), a = 1 - p, b = -q, c = -r, d = 1 - s, det = a * d - b * c;
    if (Math.abs(det) < 1e-9) { row.length = 0; return; }
    for (let e = 0; e < row.length; e += 5) { const [x, y, v, w] = [row[e + 1], row[e + 2], row[e + 3], row[e + 4]]; row[e + 1] = (d * x - b * v) / det; row[e + 2] = (d * y - b * w) / det; row[e + 3] = (a * v - c * x) / det; row[e + 4] = (a * w - c * y) / det; }
  });
  const solve = (row) => { for (let i = 0; i < row.length;) if (row[i] < 0) { const z = -1 - row[i]; more(row, rows[z], take(row, i)); i = 0; } else i += 5; };
  for (let z = rows.length - 1; z >= 0; z--) solve(rows[z]);
  const at = [], from = [0], of = [], by = [], tellAt = (k, row) => { at.push(k); for (let e = 0; e < row.length; e += 5) { of.push(row[e]); by.push(row[e + 1], row[e + 2], row[e + 3], row[e + 4]); } from.push(of.length); };
  for (const { k, still, parts } of seen) {
    parts.forEach(solve);
    still.forEach((l, c) => { const row = []; l.forEach((m, e) => { add(row, e * n + k, ...m); more(row, parts[e], [(e === c) - m[0], -m[1], -m[2], (e === c) - m[3]]); }); tellAt(c * n + k, row); });
  }
  for (let z = 0; z < told; z++) { const i = order[z] % L; tellAt(((order[z] - i) / L) * n + list[i], rows[z]); }
  return { at: Int32Array.from(at), from: Int32Array.from(from), of: Int32Array.from(of), by: Float64Array.from(by) };
}
function tell({ at, from, of, by }, x, y) {
  for (let i = 0, e = 0; i < at.length; i++) {
    let a = 0, b = 0;
    for (const to = from[i + 1]; e < to; e++) { const u = x[of[e]], v = y[of[e]], f = 4 * e; a += by[f] * u + by[f + 1] * v; b += by[f + 2] * u + by[f + 3] * v; }
    x[at[i]] = a; y[at[i]] = b;
  }
}

// ---- the steps

/** One step of one of a state's two numbers, over one of its parts (from the texel `o` on): the film's last picture but one, p, becomes the next, w and p being the last two, and as much as `g` of it is gathered in s. The nine-point Laplacian; the sums of a column are kept for the next texel. */
function step(w, p, s, A, C, spans, W, o, g) {
  for (let q = 0; q < spans.length; q += 2) {
    let k = spans[q], j = o + k, x0 = w[j - 1], x1 = w[j], v0 = w[j - 1 - W] + w[j - 1 + W], v1 = w[j - W] + w[j + W];
    for (const end = spans[q + 1]; k < end; k++, j++) {
      const x2 = w[j + 1], v2 = w[j + 1 - W] + w[j + 1 + W], x = C[k] * x1 - p[j] + A[k] * (4 * (x0 + x2 + v1) + v0 + v2);
      p[j] = x; s[j] += g * x;
      x0 = x1; x1 = x2; v0 = v1; v1 = v2;
    }
  }
}

/** One state under way: { k, law, told, steps (of how many), done, x, y (what has been gathered), go() }. start(a, b) puts down what its film begins with; it may give more of that, { much, put }, to come in after the first round. */
function stateOf(D, beside, h, k, band, K, start) {
  const { P, W, n, dx, unit, spans } = D, law = lawOf(P, h, K), told = toldFrom(D, beside, law, K), A = new Float64Array(n), C = new Float64Array(n), make = () => new Float64Array(K * n), each = (f) => { for (let q = 0; q < spans.length; q += 2) for (let j = spans[q]; j < spans[q + 1]; j++) f(j); };
  let least = Infinity;
  each((j) => { least = Math.min(least, unit[j]); });
  const dt = STEP * least * dx, beat = 2 * Math.asin(Math.min(0.99, 0.5 * k * dt)), steps = stepsFor(k, dt, band), x = make(), y = make(), none = make();
  each((j) => { A[j] = (dt / (unit[j] * dx)) ** 2 / 6; C[j] = 2 - 20 * A[j]; });
  /** A film that begins at rest with what `put` puts down: its two numbers there, and a step before. */
  const filmOf = (put) => {
    const a = make(), b = make(), p = make(), q = make(), more = put(a, b), soft = new Float64Array(n).fill(0.02), rest = new Float64Array(n).fill(0.6);
    // (what is sharp, by a wall that cuts a spot off, is let go out as heat does: a texel is given 0.4 of what its neighbors have more)
    for (let z = 0; z < 12; z++) { tell(told, a, b); for (let c = 0; c < K; c++) { p.fill(0); q.fill(0); step(a, p, none, soft, rest, spans, W, c * n, 0); step(b, q, none, soft, rest, spans, W, c * n, 0); each((j) => { a[c * n + j] = p[c * n + j]; b[c * n + j] = q[c * n + j]; }); } }
    // (it is the same a step before its beginning as a step after: the mean of the two is half of what a step from nothing would be)
    tell(told, a, b); p.fill(0); q.fill(0);
    for (let c = 0; c < K; c++) { step(a, p, none, A, C, spans, W, c * n, 0); step(b, q, none, A, C, spans, W, c * n, 0); }
    for (let j = 0; j < K * n; j++) { p[j] *= 0.5; q[j] *= 0.5; }
    return { a, b, p, q, more };
  };
  let { a, b, p, q, more } = filmOf(start);
  for (let j = 0; j < K * n; j++) { x[j] = 0.5 * a[j]; y[j] = 0.5 * b[j]; }
  const me = { h, k, law, told, steps, done: 0, x, y, go() {
    if (more && me.done === Math.round(TAU / beat)) { const late = filmOf(more.put); for (const [to, by] of [[a, late.a], [b, late.b], [p, late.p], [q, late.q]]) for (let j = 0; j < K * n; j++) to[j] += more.much * by[j]; more = null; }
    const s = ++me.done, g = Math.cos((0.25 * TAU * s) / steps) * Math.cos(s * beat);
    tell(told, a, b);
    for (let c = 0; c < K; c++) { step(a, p, x, A, C, spans, W, c * n, g); step(b, q, y, A, C, spans, W, c * n, g); }
    let t = a; a = p; p = t; t = b; b = q; q = t;
  } };
  return me;
}

/**
 * The two states on the grid G (gridOf, with texels as wide as quantumGrid says), `sources` as sourcesOf has them; `tiles`: 1, or one part for each color or family of colors.
 * `from`: what they go on from, under a slider (goesOnFrom).
 *   run(ms)      goes on for about so many ms, one step at the least, and says whether all is done
 *   picture()    brings `at` up to date with what has been gathered, and gives it
 *   at           four numbers a texel, Re B1, Im B1, Re B2, Im B2, one in size, the mean over the piece and over the colors that go into one another: the parts side by side, a picture G.w × tiles wide and G.h high. Filled for three
 *                texels beyond the walls, and up the horns of the cusps as far as a ring has texels
 *   steps, of    how many steps are done, of how many
 *   ground       1 for each texel of G that is worked out, 0 for one that is told
 */
export function createStates(P, G, sources, { wave, seed = 1, tiles: K = 1, from = null }) {
  const D = groundOf(P, G, sources, wave), { W, H, n, dx, own, unit, spans, placeIn, isOpenAt, horns } = D, { kind, kinds } = P, beside = besideOf(D), band = bandOf(P, wave), k1 = TAU / wave;
  // the colors that the law puts in one another's places
  const orbits = [];
  for (let c = 0; c < K; c++) if (!orbits.some((o) => o.includes(c))) orbits.push(K > 1 ? [...new Set(kinds.map(({ p }) => p[c]))] : [0]);
  const states = [1, SECOND].map((f, i) => {
    const spots = (a, b) => orbits.forEach((o, z) => startOf(D, sources, wave, 64 * seed + 2 * z + i, a, b, Math.min(...o) * n, K));
    return stateOf(D, beside, i + 1, f * k1, band, K, from ? (a, b) => { const much = smoothstep(0.08, 0.2, Math.abs(goesOnFrom(D, from, K, i, a, b) / (f * k1) - 1)); return much && { much, put: spots }; } : spots);
  });
  const at = new Float32Array(4 * K * n), x = new Float64Array(K * n), y = new Float64Array(K * n), [one, two] = states;
  const me = {
    at, steps: 0, of: one.steps + two.steps, ground: own,
    run(ms) {
      const until = nowMs() + ms;
      while (me.steps < me.of) {
        // (eight of the one and eight of the other, so that both come up together)
        const s = two.done === two.steps || (one.done < one.steps && !(me.steps & 8)) ? one : two;
        s.go(); me.steps++;
        if (nowMs() >= until) break;
      }
      return me.steps >= me.of;
    },
    picture() { states.forEach(paint); return at; },
  };
  const isBack = kinds.some((q) => q.r), isApart = kinds.some((q) => q.late);

  /** One state as it has been gathered so far, into its two numbers of `at`. */
  function paint({ k, law, told, x: s, y: t }, z) {
    let area = 0;
    for (let q = 0; q < spans.length; q += 2) for (let j = spans[q]; j < spans[q + 1]; j++) area += unit[j] * unit[j];
    for (const o of orbits) {
      // Sums over the ground, of |B|² and of B² (its two numbers): of what the colors have in common, their mean, and of what each has besides it. Either keeps the law, and the two are strangers to one another.
      const of = o.length, common = [0, 0, 0], apart = [0, 0, 0], put = (to, m, u, v) => { to[0] += m * (u * u + v * v); to[1] += m * (u * u - v * v); to[2] += 2 * m * u * v; };
      for (let q = 0; q < spans.length; q += 2) for (let j = spans[q]; j < spans[q + 1]; j++) {
        const m = unit[j] * unit[j];
        let u = 0, v = 0;
        if (of > 1 && !isApart) { for (const c of o) { u += s[c * n + j] / of; v += t[c * n + j] / of; } put(common, of * m, u, v); }
        for (const c of o) put(apart, m, s[c * n + j] - u, t[c * n + j] - v);
      }
      // A state of a law that turns by nothing or by half a round is two standing waves, a quarter of its round apart. They are made as strong as one another and strangers to one another, as far as that goes, by g times the state
      // turned over more: so no moment of the film is dark all over. And where the colors have more in common than each has of its own, the picture is white and hardly a color is seen: then that is made as weak as the rest (`less`;
      // never nothing: along a mirror that changes the colors there is nothing else). Either changes the other, a little. (Of colors that come over a wall one later than another the mean keeps no law: isApart.)
      const isTurned = law.some(({ T }) => T.some((m) => Math.abs(m[2]) > 1e-6));
      let less = 1, gx = 0, gy = 0;
      const strong = ([e, u2, uv]) => (1 + gx * gx + gy * gy) * e + 2 * (gx * u2 + gy * uv);
      for (let round = 0; round < 6; round++) {
        const [e, u2, uv] = apart.map((x, i) => x + less * less * common[i]);
        if (!isTurned && e) { const p = u2 / e, r = isBack ? 0 : uv / e, is = Math.hypot(p, r), l = Math.min(0.9, is), f = is > 1e-9 ? -l / is / (1 + Math.sqrt(1 - l * l)) : 0; gx = f * p; gy = f * r; }
        const alike = strong(common), rest = strong(apart);
        if (round < 5) less = rest > 1e-4 * alike ? Math.min(1, Math.sqrt(rest / Math.max(1e-30, alike))) : 1;
      }
      const size = 1 / Math.sqrt(Math.max(1e-30, (strong(apart) + less * less * strong(common)) / (area * of)));
      for (let j = 0; j < n; j++) {
        let a = 0, b = 0;
        if (less < 1) for (const c of o) { a += ((1 - less) * s[c * n + j]) / of; b += ((1 - less) * t[c * n + j]) / of; }
        for (const c of o) { const i = c * n + j, u = s[i] - a, v = t[i] - b; x[i] = size * (u + gx * u + gy * v); y[i] = size * (v + gy * u - gx * v); }
      }
    }
    tell(told, x, y);
    for (let j = 0; j < n; j++) if (!own[j]) { const i = beside.spot[j]; if (i < 0 || i >= beside.first) for (let c = 0; c < K; c++) x[c * n + j] = y[c * n + j] = 0; }
    fillBeside(law);
    horns.forEach((horn) => fillHorn(horn, law, k));
    write(k, z);
  }
  /** What lies beside the ground, told from home by a cubic, three times over: what one reads may lie beyond a wall itself. */
  function fillBeside(law) {
    const { list, home, from, X, Y, self } = beside;
    for (let round = 0; round < 3; round++) for (let i = 0; i < list.length; i++) {
      const { T: Ts, from: parts } = law[home[i].vi], k = list[i];
      for (let c = 0; c < K; c++) {
        const T = Ts[c], o = parts[c] * n + from[i], w = parts[c] === c ? self[i] : 0;
        let u = 0, v = 0;
        for (let b = 0; b < 4; b++) { const l = o + b * W, h = Y[4 * i + b]; u += h * (X[4 * i] * x[l] + X[4 * i + 1] * x[l + 1] + X[4 * i + 2] * x[l + 2] + X[4 * i + 3] * x[l + 3]); v += h * (X[4 * i] * y[l] + X[4 * i + 1] * y[l + 1] + X[4 * i + 2] * y[l + 2] + X[4 * i + 3] * y[l + 3]); }
        const j = c * n + k;
        if (w) { u -= w * x[j]; v -= w * y[j]; }
        let p = T[0] * u + T[1] * v, q = T[2] * u + T[3] * v;
        if (w) { const A = 1 - w * T[0], B = -w * T[1], E = 1 - w * T[3], F = -w * T[2], det = A * E - B * F; if (Math.abs(det) > 1e-6) { const g = (E * p - B * q) / det; q = (A * q - F * p) / det; p = g; } }
        x[j] = p; y[j] = q;
      }
    }
  }
  /** Up a horn: the mean of the state round the cusp where the ground ends, the rings that it makes above, and below the top what the ground has besides them, less and less of it. */
  function fillHorn({ along, tips }, law, k) {
    const mean = new Float64Array(2 * K), kk = k * k - 0.25, q = Math.sqrt(Math.max(1e-6, Math.abs(kk)));
    for (const { u, v, vi } of along) {
      const i = Math.max(1, Math.min(W - 3, Math.floor(u))), j = Math.max(1, Math.min(H - 3, Math.floor(v))), X = cubic(u - i), Y = cubic(v - j), { T: Ts, from } = law[vi];
      for (let c = 0; c < K; c++) { const T = Ts[c]; let p = 0, r = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const l = from[c] * n + (j + b - 1) * W + i + a - 1, w = X[a] * Y[b]; p += w * x[l]; r += w * y[l]; } mean[2 * c] += (T[0] * p + T[1] * r) / along.length; mean[2 * c + 1] += (T[2] * p + T[3] * r) / along.length; }
    }
    for (const { vi, list } of tips) {
      const { T: Ts, from } = law[vi];
      for (const { k: j, y: high } of list) {
        const l = Math.log(high), f = Math.sqrt(high) * (kk > 0 ? Math.cos(q * l) - Math.sin(q * l) / (2 * q) : Math.cosh(q * l) - Math.sinh(q * l) / (2 * q)), rest = 1 - smoothstep(1 / OVER, 1, high);
        // (the copy's part c is the part from[c] of home: here home is told from the copy)
        for (let c = 0; c < K; c++) { const T = Ts[c], det = T[0] * T[3] - T[1] * T[2], a = mean[2 * c], b = mean[2 * c + 1], o = from[c] * n + j, p = (f * (T[3] * a - T[1] * b)) / det, r = (f * (T[0] * b - T[2] * a)) / det; x[o] = p + rest * (x[o] - p); y[o] = r + rest * (y[o] - r); }
      }
    }
  }
  /** Into the picture: the soft reading of the display takes a sixth of (k dx)² off a wave, and that is given to it beforehand. Where a wave has too few texels to be told it is let go out, up a horn, and sooner toward the end of a funnel, where it would stop short. */
  function write(k, z) {
    for (let j = 0; j < n; j++) {
      const m = k * unit[j] * dx, f = (1 + Math.min(1, m) ** 2 / 6) * edge[j] * (goesOn[j] ? 1 - smoothstep(...(goesOn[j] === 1 ? [1.05, 1.95] : [0.55, 1.1]), m) : 1), i = j % W, o = 4 * ((j - i) * K + i) + 2 * z;
      for (let c = 0; c < K; c++) { at[o + 4 * c * W] = f * x[c * n + j]; at[o + 4 * c * W + 1] = f * y[c * n + j]; }
    }
  }
  // where the piece goes on for ever: 1 up a horn, 2 out a funnel (beside its walls too). At the grid's own end either goes out as well, for the card reads on what stands there
  const goesOn = new Uint8Array(n), edge = new Float32Array(n).fill(1);
  // what is told anew of a horn's texels: how high each lies, the end of the ground as the measure
  for (const { along, tips } of horns) {
    for (const q of along) { const [a, b] = placeOf(kind, q.x); q.u = (a - G.x0) / dx - 0.5; q.v = (b - G.y0) / dx - 0.5; }
    for (const t of tips) t.list = [];
  }
  const tips = horns.flatMap((h) => h.tips);
  if (kind === 'H' && P.hasIdeal) for (let j = 0; j < n; j++) {
    const [a, b] = placeIn(j), i = j % W, l = (j - i) / W, e = Math.min(i, l, W - 1 - i, H - 1 - l), x = tips.length && a * a + b * b < 0.9999 ? pointOf(kind, a, b) : null, h = beside.spot[j] >= 0 ? beside.home[beside.spot[j]] : null;
    if (h ? isOpenAt(G.x0 + (h.u + 0.5) * dx, G.y0 + (h.v + 0.5) * dx) : isOpenAt(a, b)) goesOn[j] = 2;
    if (x) for (const t of tips) { const high = heightAt(t.tip, x) / t.top; if (high > 1 || (high > 1 / OVER && (own[j] || h))) t.list.push({ k: j, y: high }); if (high > 1) goesOn[j] = 1; }
    if (e < 4 && (goesOn[j] || G.map[4 * j + 3] > 0.5)) edge[j] = [0, 0, 0.2, 0.7][e];
  }
  return me;
}

/**
 * What the waves begin as: a soft spot at each place that they come from, each a quarter of a round on from the last, and smaller ones by chance about the piece, so that no two of its sides are alike. Into the part that begins at
 * the texel `o`. Where each color has a part, what begins at a center that changes the colors soon stands there in all of them alike: such a one is half as strong, and there is another half the way to the piece's middle.
 */
/**
 * Under a slider the waves begin as what stood at the same places of the chart, `from`: { at, grid }, the picture that was read of the last ones, on their grid. That is a state of the surface as it was, and nearly one of the surface
 * as it is: what is gathered of it is that from the first step on, and is right by the last. (From the spots of a beginning the picture fell to pieces at the first step of a hand, and was whole again after the last.) It gives the wave
 * number that they have here: after a leap of the slider nothing of them is in the band that is asked for, and what leaks past it had waves by two thirds too long. So the farther off it is, the more of the spots there is besides;
 * they come in after a round, when the first pictures of the last states are seen, and a hand that goes on has none of them.
 */
function goesOnFrom({ W, n, own, unit, spans, placeIn, dx: wide }, { at, grid: { x0, y0, dx, w, h } }, K, state, a, b) {
  for (let q = 0; q < spans.length; q += 2) for (let k = spans[q]; k < spans[q + 1]; k++) {
    const [x, y] = placeIn(k), u = Math.max(0, Math.min(w - 1.001, (x - x0) / dx - 0.5)), v = Math.max(0, Math.min(h - 1.001, (y - y0) / dx - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    for (let c = 0; c < K; c++) {
      const o = 4 * ((j * K + c) * w + i) + 2 * state, up = 4 * K * w, read = (e) => (1 - g) * ((1 - f) * at[o + e] + f * at[o + 4 + e]) + g * ((1 - f) * at[o + up + e] + f * at[o + up + 4 + e]);
      a[c * n + k] = read(0); b[c * n + k] = read(1);
    }
  }
  let bent = 0, all = 0;
  for (const s of [a, b]) for (let c = 0; c < K; c++) for (let q = 0; q < spans.length; q += 2) for (let k = spans[q]; k < spans[q + 1]; k++) if (own[k - 1] && own[k + 1] && own[k - W] && own[k + W]) {
    const j = c * n + k;
    bent += s[j] * (4 * s[j] - s[j - 1] - s[j + 1] - s[j - W] - s[j + W]); all += (unit[k] * wide * s[j]) ** 2;
  }
  return Math.sqrt(Math.max(0, bent) / Math.max(1e-30, all));
}

function startOf({ P, G, W, spans, dx }, sources, wave, seed, a, b, o, K) {
  const { even, bell } = chance(seed), { kind } = P, R = 0.16 * wave, spots = [];
  const spot = (x, y, f, turn) => { const l = 1 + 0.3 * Math.abs(bell()), e = TAU * (turn + 0.08 * bell()); spots.push({ x, y, f, c: [l * Math.cos(e), bell(), bell(), l * Math.sin(e), bell(), bell()] }); };
  const changes = sources.map((s) => K > 1 && kindsAbout(P, s).some((vi) => P.kinds[vi].p.some((to, c) => to !== c)));
  sources.forEach((s, i) => spot(...placeOf(kind, s.x), (changes[i] ? 0.5 : 1) * Math.sqrt(Number.isFinite(s.order) && s.order < 99 ? Math.max(1, s.order) : 1), 0.25 * i + 0.06));
  sources.forEach((s, i) => { if (changes[i]) { const [x, y] = placeOf(kind, s.x); spot(0.5 * x, 0.5 * y, 1, 0.25 * i + 0.18); } });
  for (let i = 0; i < 8; i++) { const e = TAU * even(), r = Math.sqrt(even()) * Math.min(P.reach(e), kind === 'H' ? 0.8 : Infinity); spots.push({ x: r * Math.cos(e), y: r * Math.sin(e), f: 0.15, c: [bell(), 2 * bell(), 2 * bell(), bell(), 2 * bell(), 2 * bell()] }); }
  for (const { x, y, f, c } of spots) {
    const u = unitAt(kind, x * x + y * y) / R;
    for (let q = 0; q < spans.length; q += 2) {
      const j0 = Math.floor(spans[q] / W), Y = (G.y0 + (j0 + 0.5) * dx - y) * u;
      if (Y * Y < 16) for (let k = spans[q]; k < spans[q + 1]; k++) { const X = (G.x0 + (k - j0 * W + 0.5) * dx - x) * u, d = X * X + Y * Y; if (d < 16) { const g = f * Math.exp(-d); a[o + k] += g * (c[0] + c[1] * X + c[2] * Y); b[o + k] += g * (c[3] + c[4] * X + c[5] * Y); } }
    }
  }
}
