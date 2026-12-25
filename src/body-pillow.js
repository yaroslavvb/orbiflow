// body-pillow.js — the flat pillow 2222 as the page shows it and cuts it: whole, or cut round two of its cone points, with the halves a little apart.
//
// His ask of Wed 23 Dec 2026, 23:06: "Ideally, use the same shape, and the cut functionality works with it." 2222 is the one flat surface that a hand can cut (flat.js). body-figure.js has the hyperbolic
// ones, by their hexagons; until Thu 24 Dec 2026 a cut of 2222 still put two bare balls on a neck in place of the page's own shape.
//
// Here it takes little, for any two flat pillows differ by one linear map. The shape keeps its points, and each has two numbers: how far it lies along the square pillow that the page opens with, and how far
// up it, in steps from cone point to cone point. A pillow that he has cut or slid counts its own steps, along its own fold, and these are whole combinations of the first (`mark`). So a slider and a cut are
// a product of two small matrices, and a cut runs half-way between two rows of cone points. How the mesh opens there, and how wide its cuffs are, is told as on every other surface (body-cut.js, body-spread.js).
//
// Pure: no DOM, no WebGL.
//
//   isPillow(m)                   is it 2222?   asItOpens(m): and as the page opens it, neither cut round other points nor slid?
//   pillowWord({ st })            what a state of it is known by (body-figure.js, wordOf)
//   makingPillow(model, pause)    in steps (in-steps.js) -> its figure: it answers all that the one of createBodyFigure does (body-figure.js)

import { apply, mul } from './hyp.js';
import { AREA, findArcFlat, invMove } from './flat.js';
import { coursesOf, CUFF, fromRims, GAP, hitOn, numbersOn } from './body-cut.js';
import { openingOf } from './body-spread.js';
import { evenCuffs } from './body-cuffs.js';
import { coarse, dashed } from './body-draw.js';
import { createTwists, twistsAt } from './body-twist.js';
import { HOME_EYE } from './round-plate.js';
import { axesOf, viewOf } from './turn.js';
import { createRest, keep, whole as atOnce } from './in-steps.js';
import { doCut, makeModel } from './model.js';
import { wornShape } from './skin-sheet.js';
import { skinStart } from './skin-print.js';

/** So long a cut takes to open, or to close, ms: as on the others (body-figure.js). */
const OPENS = 900;
/** A tap means the cone point that lies so near, in the pattern (they stand 1 apart on the square pillow); in the middle of a face it means none. */
const NEAR_END = 0.62;
/** Where the line passes a point of the mesh by less than this share of an edge, the point is taken to be on it: no splinter is left there. */
const SNUG = 0.03;
/** The same for the edge of a cuff, which nobody sees put right after: the rim opens with its bends rounded, and the edge kept every one of these. At 0.03 it had corners of two pixels where he brings the figure near, and the page's meter of jagged bands found them (cut-band-edge.js, Thu 24 Dec 2026). */
const BY_CUFF = 0.01;

export const isPillow = (m) => !!m && m.kind === 'E' && !m.euclid && !!m.st?.pair;
export const pillowWord = ({ st }) => `${st.pair}|${st.other}|${st.len}|${st.tw || 0}`;
/** Where the cone points of the square pillow are, in steps along and up it. */
const CONES = [[0, 0], [1, 0], [1, 1], [0, 1]];
const OPEN = pillowWord({ st: { pair: [0, 1], other: [3, 2], len: 2, tw: 0 } });
export const asItOpens = (m) => pillowWord(m) === OPEN;

const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }, round = Math.round;

// ---- its places, in steps -----------------------------------------------------------------------------------------------

/** A step along the pillow st is [w, 0] in the pattern, and one up it [s, h]. */
const stepsOf = ({ len, tw }) => ({ w: len / 2, s: (tw || 0) * len, h: AREA / len });
/** What a mark makes of a place u, v of the square pillow: the pillow's own steps. */
const marked = ([a, b, c, d, x, y], u, v) => [a * u + b * v + x, c * u + d * v + y];
/**
 * The mark of a pillow whose cuts' history is not known, as an address has it: its cone points say which steps are odd and which even, and of all marks that fit, it is the one that draws the pattern out the
 * least from where the square pillow has it. By the Length and Twist, that is, which such a cut has as it comes out of the square pillow, and not by those that he has slid it to: else the cut would be
 * another on the shape when he comes back to it by its address. (It was at 60 of 165 places of the two sliders: a level cut came back winding round the pillow. A reader found it, Thu 24 Dec 2026)
 */
function markOf(st) {
  const [p, q] = st.pair, to = [], { w, s, h } = stepsOf((p + q) % 2 ? { len: 2, tw: 0 } : { len: 2 * Math.SQRT2, tw: p < q ? 0.25 : -0.25 }), even = (v) => v % 2 === 0;
  to[st.pair[0]] = [0, 0]; to[st.pair[1]] = [1, 0]; to[st.other[0]] = [0, 1]; to[st.other[1]] = [1, 1];
  const [x, y] = to[0];
  let best = [1, 0, 0, 1, x, y], least = Infinity;
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) for (let d = -4; d <= 4; d++) {
    if (a * d - b * c !== 1 || !CONES.every(([u, v], f) => even(a * u + b * v + x - to[f][0]) && even(c * u + d * v + y - to[f][1]))) continue;
    const m = [a * w + c * s, b * w + d * s, c * h, d * h], cost = m.reduce((q, v) => q + v * v, 0) + 1e-6 * ((m[0] - 1) ** 2 + m[1] ** 2 + m[2] ** 2 + (m[3] - 1) ** 2);
    if (cost < least - 1e-12) { least = cost; best = [a, b, c, d, x, y]; }
  }
  return best;
}
/** The mark after a cut or a join: the pattern has stood still, and is told by another fold. null where it has not. */
function markAfter(mark, before, now) {
  const R = mul(invMove(now.st.view), before.st.view), p = stepsOf(before.st), q = stepsOf(now.st);
  const to = (u, v) => { const [x, y] = apply(R, [u * p.w + v * p.s, v * p.h, 1]), up = y / q.h; return [(x - up * q.s) / q.w, up]; };
  const o = to(0, 0), e = to(1, 0), f = to(0, 1), T = [e[0] - o[0], f[0] - o[0], e[1] - o[1], f[1] - o[1], ...o];
  if (!T.every((v) => Math.abs(v - round(v)) < 0.02)) return null;
  const [a, b, c, d, x, y] = T.map(round), [A, B, C, D, X, Y] = mark;
  return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, a * X + b * Y + x, c * X + d * Y + y];
}
/** By how much of a step a place lies nearer to the rows of the first two cone points than to those of the others: 1/2 on theirs, 0 on the cut half-way, −1/2 on the others'. v: how far up it is. */
const nearer = (v) => 0.5 - Math.abs(v - 2 * round(v / 2));

// ---- the mesh, and the line of a cut in it --------------------------------------------------------------------------------

let square = null;
/** The page's own shape, once: { home, worn, X, N, Q (each point's steps), tri, twin, corner, facet, n, size, middle, sheet, way, tips }. */
function* squareOf(pause) {
  if (square) return square;
  const home = makeModel('2222'), worn = wornShape(home), mesh = worn.mesh.at(1), n = mesh.pos.length / 3, { w, s, h } = stepsOf(home.st), Q = new Float64Array(2 * n), size = worn.radius, seen = new Map();
  yield* pause();
  for (let i = 0; i < n; i++) { const [x, y] = apply(worn.home, [mesh.places[3 * i], mesh.places[3 * i + 1], 1]), up = y / h; Q[2 * i] = (x - up * s) / w; Q[2 * i + 1] = up; }
  // (over the seam that the sheet is sewn along each point is there twice, in the same place)
  const twin = Int32Array.from({ length: n }, (_, i) => { const key = [0, 1, 2].map((k) => round((1e5 * mesh.pos[3 * i + k]) / size)).join(); if (!seen.has(key)) seen.set(key, i); return seen.get(key); });
  const X = Float64Array.from(mesh.pos), N = Float64Array.from(mesh.norm), tri = Uint32Array.from(mesh.tri), at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
  let holds = 0;
  for (let j = 0; j < tri.length; j += 3) { const [a, b, c] = [at(tri[j]), at(tri[j + 1]), at(tri[j + 2])]; holds += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  const off = (i, [u, v]) => { const p = Q[2 * i] - u, q = Q[2 * i + 1] - v; return Math.hypot(p - 2 * round(p / 2), q - 2 * round(q / 2)); };
  const tips = CONES.map((c) => { let best = 0; for (let i = 1; i < n; i++) if (off(i, c) < off(best, c)) best = i; return best; });
  return (square = { home, worn, mesh, X, N, Q, tri, twin, corner: Int32Array.from({ length: n }, (_, i) => i), facet: Int32Array.from({ length: tri.length / 3 }, (_, j) => j), n, size, middle: worn.centre.slice(), sheet: { X, tri, weld: twin }, way: Math.sign(holds) || 1, tips });
}
/** Two points of the surface as one word, whichever comes first. */
const pairOf = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);

/**
 * The mesh with the line f = 0 in it. f: a number for each point, the same on both copies of one; it is changed in place where the line passes close by one. The new points are told alike on both copies of an edge.
 * -> the mesh, its points from the first n on new, with `side`: on which side of the line each triangle is, 1 or −1; `f` for all its points; `from`: the triangle that each is a part of
 */
function sliced({ X, N, Q, tri, twin, corner, facet, n }, f, snug = SNUG) {
  const on = new Uint8Array(n);
  for (let k = 0; k < tri.length; k++) { const a = tri[k], b = tri[k % 3 === 2 ? k - 2 : k + 1]; if (f[a] * f[b] < 0) { const t = f[a] / (f[a] - f[b]); if (t < snug) on[twin[a]] = 1; if (t > 1 - snug) on[twin[b]] = 1; } }
  const F = Array.from(f, (v, i) => (on[twin[i]] ? 0 : v)), P = { X: Array.from(X), N: Array.from(N), Q: Array.from(Q), twin: Array.from(twin), corner: Array.from(corner) }, made = new Map(), first = new Map(), out = [], parts = [], side = [], from = [];
  const make = (a, b) => {
    const own = pairOf(a, b);
    if (made.has(own)) return made.get(own);
    const v = F.length, one = pairOf(twin[a], twin[b]), t = F[a] / (F[a] - F[b]), mix = (A, w, k) => A[w * a + k] + t * (A[w * b + k] - A[w * a + k]), m = [mix(N, 3, 0), mix(N, 3, 1), mix(N, 3, 2)], l = Math.hypot(...m) || 1;
    if (!first.has(one)) first.set(one, v);
    made.set(own, v); F.push(0); P.X.push(mix(X, 3, 0), mix(X, 3, 1), mix(X, 3, 2)); P.N.push(m[0] / l, m[1] / l, m[2] / l); P.Q.push(mix(Q, 2, 0), mix(Q, 2, 1)); P.twin.push(first.get(one)); P.corner.push(-1);
    return v;
  };
  const far = (a, b) => Math.hypot(P.X[3 * a] - P.X[3 * b], P.X[3 * a + 1] - P.X[3 * b + 1], P.X[3 * a + 2] - P.X[3 * b + 2]);
  const put = (q, s, j) => { const fans = q.length < 4 ? [q] : far(q[0], q[2]) < far(q[1], q[3]) ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [[q[0], q[1], q[3]], [q[1], q[2], q[3]]]; for (const t of fans) { out.push(...t); parts.push(facet[j]); side.push(s); from.push(j); } };
  for (let j = 0; j < tri.length / 3; j++) {
    const v = [tri[3 * j], tri[3 * j + 1], tri[3 * j + 2]], up = [], down = [];
    if (!(Math.min(F[v[0]], F[v[1]], F[v[2]]) < 0)) { put(v, 1, j); continue; }
    if (!(Math.max(F[v[0]], F[v[1]], F[v[2]]) > 0)) { put(v, -1, j); continue; }
    for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; if (F[a] >= 0) up.push(a); if (F[a] <= 0) down.push(a); if (F[a] * F[b] < 0) { const m = make(a, b); up.push(m); down.push(m); } }
    put(up, 1, j); put(down, -1, j);
  }
  return { X: Float64Array.from(P.X), N: Float64Array.from(P.N), Q: Float64Array.from(P.Q), twin: Int32Array.from(P.twin), corner: Int32Array.from(P.corner), tri: Uint32Array.from(out), facet: Int32Array.from(parts), n: F.length, f: F, side, from };
}

/** The mesh parted along the line f = 0: the points on it are there once for either side, and its two rims list the same points in turn, side 0 (f above nought) on the right of the way and side 1 on the left, seen from outside. */
function parted(mesh, way) {
  const { f, side, tri } = mesh, X = Array.from(mesh.X), N = Array.from(mesh.N), Q = Array.from(mesh.Q), twin = Array.from(mesh.twin), corner = Array.from(mesh.corner), other = new Map(), T = Uint32Array.from(tri), over = new Set(), next = new Map(), copies = [new Map(), new Map()];
  for (let k = 0; k < tri.length; k++) {
    const v = tri[k], j = (k - (k % 3)) / 3;
    if (side[j] > 0 || f[v] !== 0) continue;
    if (!other.has(v)) { other.set(v, twin.length); for (let q = 0; q < 3; q++) { X.push(X[3 * v + q]); N.push(N[3 * v + q]); } Q.push(Q[2 * v], Q[2 * v + 1]); twin.push(twin[v]); corner.push(corner[v]); }
    T[k] = other.get(v);
  }
  const edges = (s, g) => { for (let k = 0; k < tri.length; k++) { const j = (k - (k % 3)) / 3, l = k % 3 === 2 ? k - 2 : k + 1; if (side[j] === s && f[tri[k]] === 0 && f[tri[l]] === 0) g(twin[tri[k]], twin[tri[l]]); } };
  edges(1, (a, b) => over.add(pairOf(a, b)));
  edges(-1, (a, b) => { if (over.has(pairOf(a, b))) next.set(a, b); });
  const line = [];
  for (let a = next.keys().next().value; a !== undefined && line.length <= next.size; a = next.get(a)) { if (a === line[0]) break; line.push(a); }
  if (way < 0) line.reverse();
  // what stays together when the halves are apart: a point of the line is another on either side of it
  const node = Int32Array.from(twin);
  for (let k = 0; k < T.length; k++) { const v = T[k], j = (k - (k % 3)) / 3; if (f[tri[k]] !== 0) continue; const its = copies[side[j] > 0 ? 0 : 1]; if (!its.has(twin[v])) its.set(twin[v], v); node[v] = its.get(twin[v]); }
  const n = twin.length;
  return { ...mesh, X: Float64Array.from(X), N: Float64Array.from(N), Q: Float64Array.from(Q), twin: Int32Array.from(twin), corner: Int32Array.from(corner), tri: T, n, node, sides: copies.map((its, s) => ({ c: 1, s, key: 'c1', other: 1 - s, rim: line.map((a) => its.get(a)) })) };
}

/** Where the home eye is, as the closed shape has it. */
const homeEye = ({ start }) => { const own = axesOf(start), { e } = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)); return [own.r, own.u, own.e].map((v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2]); };
const cuts = new Map();
/** Which line of the pillow the cut of this mark is. (About two of its cone points it is the same as about the other two) */
const lineOf = ([, , c, d]) => { const s = c < 0 || (c === 0 && d < 0) ? -1 : 1; return `${s * c || 0},${s * d || 0}`; };
/** The shape opened along the cut of this mark, as body-cut.js tells a body that is cut: { X, N, Q, n, tri (the print first, then either cuff), node, band, sides, wide, open: { D, piece } … }. In steps. */
function* cutBy(mark, pause) {
  const word = lineOf(mark);
  if (cuts.has(word)) return cuts.get(word);
  const base = yield* squareOf(pause), wide = CUFF * base.size, f = Float64Array.from({ length: base.n }, (_, i) => nearer(marked(mark, base.Q[2 * i], base.Q[2 * i + 1])[1]));
  yield* pause();
  const line = sliced(base, f);
  yield* pause();
  const halves = parted(line, base.way);
  yield* pause();
  const { d } = fromRims(halves, halves.node, halves.sides, wide), edge = sliced(halves, Float64Array.from(halves.node, (v) => { const x = d[v] - wide; return x < Infinity ? x : 1; }), BY_CUFF);
  yield* pause();
  // (a point that the cuffs' edges have made is on no rim)
  const node = Int32Array.from(edge.twin, (t, i) => (i < halves.n ? halves.node[i] : t)), band = edge.side.map((s, j) => (s > 0 ? -1 : halves.side[edge.from[j]] > 0 ? 0 : 1)), order = band.map((_, j) => j).sort((p, q) => band[p] - band[q] || p - q);
  const cut = {
    X: edge.X, N: edge.N, Q: edge.Q, n: edge.n, twin: edge.twin, corner: edge.corner, node, wide, gap: GAP, cuts: [1], ref: { st: { cuts: { 1: {} } } }, base: { size: base.size, middle: base.middle, sheet: base.sheet }, line: [mark[2], mark[3]],
    tri: Uint32Array.from(order.flatMap((j) => [edge.tri[3 * j], edge.tri[3 * j + 1], edge.tri[3 * j + 2]])), facet: Int32Array.from(order, (j) => edge.facet[j]), band: Int8Array.from(order, (j) => band[j]), sides: halves.sides,
  };
  let from = 0;
  for (const s of [-1, 0, 1]) { const count = band.filter((b) => b === s).length; if (s >= 0) Object.assign(cut.sides[s], { from, count }); from += count; }
  yield* pause();
  const D = yield* (yield* openingOf(cut, yield* coursesOf(cut, pause), pause))([0], GAP * base.size, pause);
  yield* evenCuffs(cut, D, 1, pause);
  cut.open = { D, piece: Uint8Array.from(order, (j) => (halves.side[edge.from[j]] > 0 ? 0 : 1)) };
  cut.twists = createTwists(cut, homeEye(base.worn));
  yield* cut.twists.ready(pause);
  return keep(cuts, word, cut);
}
/** The closed curve f = 0 on the mesh, its triangles in turn: { tri, at: the shares of each one's corners where the curve comes into it }; null where there is none. */
function curveOn({ tri, twin }, own) {
  // (both copies of a point of the seam are told alike: by the last digit the one may lie above the line and the other below)
  const f = Float64Array.from(twin, (t) => own[t]), mates = new Map(), up = (v) => f[v] >= 0, after = (k) => (k % 3 === 2 ? k - 2 : k + 1), crosses = (k) => up(tri[k]) !== up(tri[after(k)]), out = { tri: [], at: [] };
  for (let k = 0; k < tri.length; k++) { const key = pairOf(twin[tri[k]], twin[tri[after(k)]]); mates.set(key, [...(mates.get(key) ?? []), k]); }
  const begin = tri.findIndex((_, k) => crosses(k));
  for (let k = begin, steps = 0; k >= 0 && steps < tri.length; steps++) {
    const j = k - (k % 3), l = after(k), t = f[tri[k]] / (f[tri[k]] - f[tri[l]]), at = [0, 0, 0];
    at[k % 3] = 1 - t; at[l % 3] = t;
    out.tri.push(j / 3); out.at.push(...at);
    const exit = [j, j + 1, j + 2].find((q) => q !== k && crosses(q));
    k = mates.get(pairOf(twin[tri[exit]], twin[tri[after(exit)]])).find((q) => q !== exit) ?? -1;
    if (k === begin) return out;
  }
  return null;
}

// ---- the figure ---------------------------------------------------------------------------------------------------------

export function* makingPillow(model, pause) {
  const base = yield* squareOf(pause), { home, worn, size, tips } = base, { id } = worn, stance = { id, start: worn.start };
  const bare = { ...base, node: base.twin, band: new Int8Array(base.tri.length / 3).fill(-1), sides: [], cuts: [], open: null };
  let mark = markOf(model.st), latest = model, cut = null, pos = null, norm = null, step = 0, token = {}, stood = '', apart = 0;
  /** Is it cut, and how far have the halves come out: 0 to 1; on their way since `at` (−1: with the next picture), from `was`. */
  let open = false, ajar = 0, way = null;
  let said = '', m = null, told = null, parts = null, shade = null, loop = null, loopFor = '';

  function use(made) { cut = made; pos = Float32Array.from(cut.X); norm = Float32Array.from(cut.N); step++; token = {}; stood = said = loopFor = ''; shade = parts = loop = null; }
  use(model.st.vis ? yield* cutBy(mark, pause) : bare);

  /** The model's places on the mesh, about the middle of the sheet, where they are not those of the last call. */
  function tell(now) {
    latest = now;
    const word = `${mark}|${pillowWord(now)}`;
    if (word === said) return;
    said = word;
    const { w, s, h } = stepsOf(now.st), { Q, n } = cut, P = new Float64Array(3 * n), uv = new Float32Array(2 * n), low = [Infinity, Infinity], high = [-Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const [u, v] = marked(mark, Q[2 * i], Q[2 * i + 1]), x = u * w + v * s, y = v * h;
      P[3 * i] = x; P[3 * i + 1] = y; P[3 * i + 2] = 1;
      if (i < base.n) { low[0] = Math.min(low[0], x); low[1] = Math.min(low[1], y); high[0] = Math.max(high[0], x); high[1] = Math.max(high[1], y); }
    }
    const mx = (low[0] + high[0]) / 2, my = (low[1] + high[1]) / 2;
    let wide = 0;
    for (let i = 0; i < n; i++) { uv[2 * i] = P[3 * i] -= mx; uv[2 * i + 1] = P[3 * i + 1] -= my; wide = Math.max(wide, Math.hypot(uv[2 * i], uv[2 * i + 1])); }
    told = { P, home: [1, 0, mx, 0, 1, my, 0, 0, 1], from: [1, 0, -mx, 0, 1, -my, 0, 0, 1], wide };
    parts = null; loopFor = '';
    // (places: those of the shape as it was found, whose points come first: Unfold knows by them how the pattern has moved since. body-figure.js, lifted)
    m = { pos, norm, uv, tri: cut.tri, body: token, step, places: P.subarray(0, 3 * base.n) };
  }
  function record(now, cell = null) {
    tell(now);
    const mesh = m, [a, b, c, d] = cell?.inverse ?? [1, 0, 0, 1], { P, home: h, from, wide } = told;
    return {
      id, kappa: 0, front: worn.front, mesh: { at: () => mesh }, view: mul([a, -c, 0.5, b, -d, 0.5, 0, 0, 1], mul(now.st.view, h)), camera: worn.camera, home: h, from, wide, reach: undefined, ...stance, sheet: worn.sheet, centre: worn.centre, radius: worn.radius, rails: [], seams: [], ends: [], figure,
      partsOf(rule) {
        if (parts?.rule !== rule) {
          const { tri, n } = cut, [p, q, r] = [tri[0], tri[1], tri[2]], start = skinStart(rule, h, [(P[3 * p] + P[3 * q] + P[3 * r]) / 3, (P[3 * p + 1] + P[3 * q + 1] + P[3 * r + 1]) / 3, 1]), M = start.M, places = new Float32Array(3 * n);
          for (let i = 0; i < n; i++) { const x = P[3 * i], y = P[3 * i + 1]; for (let k = 0; k < 3; k++) places[3 * i + k] = M[3 * k] * x + M[3 * k + 1] * y + M[3 * k + 2]; }
          parts = { rule, made: { tri, places, parts: [{ first: 0, count: tri.length, start, from: 0 }] } };
        }
        return parts.made;
      },
    };
  }
  /** The shape that he found, closed, as Unfold opens it: its own sheet, with the places that the pattern has on it now. */
  function* whole(now) { const shape = record(now), mesh = { ...base.mesh, uv: shape.mesh.at().uv.slice(0, 2 * base.n), places: shape.mesh.at().places }; return { ...shape, partsOf: undefined, mesh: { at: () => mesh } }; }
  const formOf = (now) => `pillow|${mark}|${pillowWord(now)}`;

  // ---- where it stands

  function cutAs(now) {
    latest = now;
    const on = !!now.st.vis;
    if (on) { const made = atOnce(cutBy(mark, createRest())); if (cut !== made) { use(made); ajar = 0; open = false; way = null; } }
    if (on === open) return;
    way = apart ? { was: ajar, at: -1, done: 0 } : null;
    if (!way) ajar = +on;
    open = on; stood = '';
  }
  function stand(share, at) {
    if (way) {
      if (way.at < 0) way.at = at;
      way.done = smooth((at - way.at) / OPENS);
      ajar = way.was + (+open - way.was) * way.done;
      if (at - way.at >= OPENS) { way = null; ajar = +open; }
    }
    const word = `${share}|${ajar}`;
    if (word === stood) return !!way;
    const rest = !way && (share === 0 || share === 1), D = cut.open?.D, k = share * ajar;
    for (let i = 0; i < pos.length; i++) pos[i] = cut.X[i] + (D ? k * D[i] : 0);
    stood = word; apart = share; step++;
    if (rest || loop) token = {};
    if (m) { m.step = step; m.body = token; }
    return !!way;
  }

  // ---- what is seen on it

  const at3 = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], off = (x, out, d) => x.map((v, k) => v + d * size * out[k]);
  function cuffs(theme, chosen) {
    if (!apart) return [];
    return cut.sides.map((x) => ({ first: 3 * x.from, count: 3 * x.count, share: smooth(1.6 * ajar) * smooth(1.4 * apart), rgb: chosen(x.key) ? theme.hi || theme.ink : theme.ink })).filter((x) => x.share > 0.002);
  }
  function marks(eye) {
    const names = tips.map((i, f) => { const x = at3(i), way3 = x.map((v, k) => cut.X[3 * i + k] - base.middle[k]), l = Math.hypot(...way3) || 1; return { key: 'f' + f, f, x, at: off(x, way3.map((v) => v / l), 0.085) }; });
    const numbers = (apart && open ? numbersOn(cut, { eye }) : []).map((q) => { const [a, b] = q.points.map(at3), x = a.map((v, k) => (v + b[k]) / 2); return { key: 'c1', c: 1, number: true, whole: true, x, at: off(x, q.out, 0.02) }; });
    return [...names, ...numbers];
  }
  function hides() {
    if (!shade) {
      const piece = new Uint8Array(cut.n);
      if (cut.open) cut.tri.forEach((i, j) => { piece[i] = cut.open.piece[(j - (j % 3)) / 3]; });
      shade = { ...coarse({ X: cut.X, n: cut.n, tri: cut.tri, piece }, 0.055 * size), step: -1 };
      shade.pos = new Float32Array(3 * shade.of.length);
    }
    if (shade.step !== step) { shade.of.forEach((i, k) => { for (let q = 0; q < 3; q++) shade.pos[3 * k + q] = pos[3 * i + q]; }); shade.step = step; }
    return { pos: shade.pos, n: shade.of.length, tri: shade.tri, m: shade.tri.length / 3 };
  }
  /** What a ray meets: a cuff is the cut; elsewhere it is the nearest cone point of that half, or none where none is near. */
  function hit(from, ray) {
    const h = hitOn(cut, pos, from, ray);
    if (!h) return null;
    if (cut.band[h.tri] >= 0 && open) return { key: 'c1', c: 1, t: h.t };
    const { w, s, h: up } = stepsOf(latest.st), q = [0, 1].map((k) => [0, 1, 2].reduce((sum, c) => sum + h.at[c] * cut.Q[2 * cut.tri[3 * h.tri + c] + k], 0)), [u, v] = marked(mark, ...q);
    let best = -1, least = Infinity;
    CONES.forEach((c, f) => {
      const [x, y] = marked(mark, ...c);
      if (open && nearer(v) > 0 !== nearer(y) > 0) return;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const p = u - x - 2 * (round((u - x) / 2) + i), r = v - y - 2 * (round((v - y) / 2) + j), d = Math.hypot(p * w + r * s, r * up); if (d < least) { least = d; best = f; } }
    });
    return least < NEAR_END ? { key: 'f' + best, f: best, t: h.t } : { t: h.t, none: true };
  }
  const rims = () => (apart && open ? cut.sides.map((x) => { const every = Math.max(1, Math.floor(x.rim.length / 48)); return { key: x.key, c: x.c, s: undefined, points: x.rim.filter((_, k) => k % every === 0).map(at3) }; }) : []);
  /** The loop that Cut would cut along, about two of the cone points: half-way between the row that they are in and the next. */
  function loopAbout(now, ends) {
    tell(now);
    const word = ends.length === 2 ? `${said}|${now.st.vis ? 1 : 0}|${ends.map((e) => JSON.stringify(e)).join()}` : '';
    if (word === loopFor) return loop;
    loopFor = word; loop = null; token = {}; m.body = token;
    if (!word) return loop;
    let arc = null;
    try { arc = findArcFlat(now.st, ...ends); } catch { return loop; }
    if (arc.tooLong) return loop;
    const { a, b, d } = arc.model, up = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d], row = AREA / (2 * d), { P, home: h } = told;
    return (loop = curveOn(cut, Float64Array.from({ length: cut.n }, (_, i) => nearer(((P[3 * i] + h[2] - a[0]) * up[0] + (P[3 * i + 1] + h[5] - a[1]) * up[1]) / row))));
  }
  function dashes() {
    if (!loop) return [];
    const { tri } = cut, n = loop.tri.length;
    return dashed(Array.from({ length: n + 1 }, (_, k) => { const j = loop.tri[k % n], w = 3 * (k % n); return [0, 1, 2].map((q) => { let x = 0; for (let c = 0; c < 3; c++) x += loop.at[w + c] * pos[3 * tri[3 * j + c] + q]; return x; }); }), size);
  }

  /** What is seen of the cut's Twist (body-figure.js, twists): either half takes half of it, for the print slides alike all over the pillow. */
  let twisted = null;
  function twists(c) {
    const { tw = 0 } = latest.st, line = String(c) === '1', word = `${step}|${line}|${ajar}|${tw}`;
    if (twisted?.word === word && twisted.of === cut) return twisted;
    return (twisted = { word, of: cut, ...(cut.twists ? twistsAt(cut.twists, cut, pos, [{ c: 1, tw, shares: [0.5, 0.5], out: apart * ajar, line }]) : { lines: [], beads: [] }) });
  }

  /** The cut about these two ends, made ready while he looks at the loop. */
  function* foresee(now, [a, b]) {
    const before = { ...now, st: { ...now.st } }, next = { ...before };
    try { doCut(next, a, b); } catch { return null; }
    return yield* cutBy(markAfter(mark, before, next) ?? markOf(next.st), createRest());
  }
  /** The model has been cut another way, or its cut was joined. */
  function after(before, now) {
    latest = now;
    const next = markAfter(mark, before, now) ?? markOf(now.st);
    if (next.join() !== mark.join()) { mark = next; said = loopFor = ''; loop = null; }
    cutAs(now);
    return true;
  }

  const figure = {
    id, home, size, stance, record, cutAs, stand, cuffs, marks, hides, hit, rims, loopAbout, dashes, arcs: () => [], twists, choose() {}, after, foresee, whole, formOf,
    fits: (now) => isPillow(now) && [...now.st.pair, ...now.st.other].join() === [...latest.st.pair, ...latest.st.other].join(),
    get step() { return step; }, get apart() { return apart; }, get moving() { return !!way; }, get cuts() { return open ? [1] : []; }, get cut() { return cut; },
  };
  return figure;
}
