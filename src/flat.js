// flat.js — 2222, the one flat sphere with cone points: a pillowcase, and its pattern in the Euclidean plane.
//
// The pillow is a cylinder of girth L whose two ends are each folded flat onto a segment between two cone points.
// Its only cut runs round the cylinder, parting one pair of cone points from the other; L is the cut's length and
// tw (in turns) says how far the far fold is slid round against the near one. The area is held at 2, so the height
// is 2 / L; the default, L = 2 and no twist, is the square pillow.
//
//   state  { orders: [2,2,2,2], pair: [a, b], other: [c, d], len, tw, vis, view }
//          the picture: view carries the model's plane into it; in the model a = (0,0), b = (L/2, 0),
//          c = (tw L, h), d = (tw L + L/2, h), and the pattern is all of that turned by half turns about those points
//
// Points are [x, y, 1] and motions 3 x 3 matrices, as in the hyperbolic case, so the pictures share their code.

import { mul, apply } from './hyp.js';

export const AREA = 2;
export const FLAT_LEN_MIN = 0.8, FLAT_LEN_MAX = 5;
export const isFlat = (orders) => orders.length === 4 && orders.every((p) => p === 2);
const wrapTw = (t) => { let r = t - Math.round(t); if (r <= -0.5 + 1e-12) r += 1; return Math.abs(r) < 1e-13 ? 0 : r; };

export const move = (x, y, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, x, s, c, y, 0, 0, 1]; };
export const invMove = (M) => { const c = M[0], s = M[3], x = M[2], y = M[5]; return [c, s, -(c * x + s * y), -s, c, -(-s * x + c * y), 0, 0, 1]; };

export function defaultFlat() {
  const st = { orders: [2, 2, 2, 2], pair: [0, 1], other: [3, 2], len: 2, tw: 0, vis: 0, born: 0, view: move(-0.5, -0.5) };
  // (other = [3, 2]: the cone points go round the square counter-clockwise, as in the hyperbolic default)
  return st;
}
const cloneFlat = (st) => ({ ...st, orders: st.orders.slice(), pair: st.pair.slice(), other: st.other.slice(), view: st.view.slice() });

/** The model's numbers: the four cone points and the two translations that span the pattern's lattice. */
export function modelOf(st) {
  const L = st.len, h = AREA / L, s = st.tw * L, pts = [];
  pts[st.pair[0]] = [0, 0, 1]; pts[st.pair[1]] = [L / 2, 0, 1];
  pts[st.other[0]] = [s, h, 1]; pts[st.other[1]] = [s + L / 2, h, 1];
  return { L, h, pts, v1: [L, 0], v2: [2 * s, 2 * h] };
}
/**
 * Of the column of the lattice that is i steps along v1: from which step along v2 to which one a cone point of it can lie within r of the place [x, y], among the steps `from` to `to`; the second is less than the first where none can. Where the
 * pillow is long and low, or turned, that is one step in thirty. (Until Wed 30 Dec 2026 a slider that had come to a Length of 5 looked at 100,000 copies for the four collars of each picture)
 */
function columnWithin({ L, h, v2: [across, up] }, i, [x, y], r, from, to) {
  // (+ 0: a step of minus nought would give its sign to a place)
  const low = Math.max(from, Math.floor((y - r - h) / up)) + 0, high = Math.min(to, Math.ceil((y + r) / up)), left = x - r - L / 2 - Math.max(0, across / 2) - i * L, right = x + r - Math.min(0, across / 2) - i * L;
  if (Math.abs(across) < 1e-9) return left > 1e-6 || right < -1e-6 ? [0, -1] : [low, high];
  const [a, b] = across > 0 ? [left / across, right / across] : [right / across, left / across];
  return [Math.max(low, Math.floor(a)) + 0, Math.min(high, Math.ceil(b))];
}
/** The cone point f of the model m, moved i steps along v1 and j along v2. */
const copyOf = (m, f, i, j) => [m.pts[f][0] + i * m.v1[0] + j * m.v2[0], m.pts[f][1] + i * m.v1[1] + j * m.v2[1]];

/**
 * Everything the pattern pane draws, within the distance R of the picture's centre (opts: sceneEuclid's, euclid-scene.js):
 *   cones [{ f, T, p }]  a copy of the cone point f at p; T carries the collar of f (drawn round its model point) there
 *   lines [{ c: 1, p, t }] the cut's copies (a point and a unit direction), when it is visible
 */
export function sceneFlat(st, R, opts = null) {
  const m = modelOf(st), V = st.view, Vi = invMove(V), at = opts?.at || [0, 0], o = apply(Vi, [at[0], at[1], 1]);
  const coneR = Number.isFinite(opts?.coneR) && opts.coneR > R ? opts.coneR : R;
  const lineR = Number.isFinite(opts?.lineR) && opts.lineR > R ? opts.lineR : R;
  const cones = [], lines = [];
  // lattice coordinates of the picture's centre, and how far to go
  const det = m.v1[0] * m.v2[1] - m.v1[1] * m.v2[0];
  const reach = (rad, v, w) => Math.ceil((rad * Math.hypot(w[0], w[1])) / Math.abs(det)) + 1;      // steps along v to cover a disc of radius rad
  // (pad: how far from its own point a figure comes into the picture, at the most: a tile of the Quotient, corner to corner. No point of a cell lies farther from its lattice point. See sceneEuclid, euclid-scene.js)
  const pad = Math.max(1, Math.hypot((Math.abs(st.tw) + 0.5) * m.L, m.h)), far = Math.max(pad, opts?.reach || 0), na = reach(coneR + far + pad, m.v1, m.v2), nb = reach(coneR + far + pad, m.v2, m.v1);
  const a0 = Math.round((o[0] * m.v2[1] - o[1] * m.v2[0]) / det), b0 = Math.round((m.v1[0] * o[1] - m.v1[1] * o[0]) / det);
  const lim = coneR + far, most = lim * lim * (1 + 1e-9);
  for (let i = a0 - na; i <= a0 + na; i++) for (let [j, to] = columnWithin(m, i, o, lim, b0 - nb, b0 + nb); j <= to; j++) {
    const tx = i * m.v1[0] + j * m.v2[0], ty = i * m.v1[1] + j * m.v2[1];
    for (let f = 0; f < 4; f++) {
      const x = m.pts[f][0] + tx, y = m.pts[f][1] + ty, dx = x - o[0], dy = y - o[1];
      if (dx * dx + dy * dy > most || Math.hypot(dx, dy) > lim) continue;
      cones.push({ f, T: mul(V, move(tx, ty)), p: apply(V, [x, y, 1]) });
    }
  }
  if (st.vis) {
    const dir = [V[0], V[3]];
    const j0 = Math.round(o[1] / m.h);
    const nj = Math.ceil((lineR + 1) / m.h) + 1;
    for (let j = j0 - nj; j <= j0 + nj; j++) {
      // the waists: half-way between the rows of cone points, y = (j + 1/2) h
      const p = apply(V, [o[0], (j + 0.5) * m.h, 1]);
      if (Math.hypot(p[0] - at[0], p[1] - at[1]) <= lineR + 1) lines.push({ c: 1, p, t: dir, step: m.h });
    }
  }
  return { kind: 'E', cones, lines };
}

/** The cone points round a model point, for its collar: every copy of every cone point within r of the model point of f. */
export function neighboursFlat(st, f, r) {
  const m = modelOf(st), c = m.pts[f], out = [], n = Math.ceil(r / Math.min(m.L / 2, m.h)) + 2, most = r * r * (1 + 1e-9);
  for (let i = -n; i <= n; i++) for (let [j, to] = columnWithin(m, i, c, r, -n, n); j <= to; j++) for (let g = 0; g < 4; g++) {
    const x = m.pts[g][0] + i * m.v1[0] + j * m.v2[0], y = m.pts[g][1] + i * m.v1[1] + j * m.v2[1], dx = x - c[0], dy = y - c[1];
    if (dx * dx + dy * dy > most) continue;
    const d = Math.hypot(dx, dy);
    if (d > 1e-9 && d <= r) out.push({ f: g, p: [x, y], d });
  }
  return out;
}

// ---- how a pillow is told, from the square one
//
// The square pillow that the page opens with has its places counted in steps, from cone point to cone point: along its fold, and up. One that he has cut counts its own steps along its own fold, and these are whole
// combinations of the first. Its mark [a, b, c, d, x, y] makes of the place u, v of the square one its own a u + b v + x and c u + d v + y. By it the page's shape knows which place of the pattern lies where on it
// (body-pillow.js), and "Time + Color" on which copy (tc-kernel.js, tcToldFrom).

/** Where the cone points of the square pillow are, in steps along and up it. */
export const CONES = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** A step along the pillow st is [w, 0] in the pattern, and one up it [s, h]. */
export const stepsOf = ({ len, tw }) => ({ w: len / 2, s: (tw || 0) * len, h: AREA / len });
/** Where the pillow st has the four, in its own steps. */
const conesOf = ({ pair, other }) => { const to = []; to[pair[0]] = [0, 0]; to[pair[1]] = [1, 0]; to[other[0]] = [0, 1]; to[other[1]] = [1, 1]; return to; };
const even = (v) => v % 2 === 0;
/** Is that a mark of the pillow st: does each cone point come to where that has it? */
export function isMark(st, [a, b, c, d, x, y]) {
  const to = conesOf(st);
  return a * d - b * c === 1 && CONES.every(([u, v], f) => even(a * u + b * v + x - to[f][0]) && even(c * u + d * v + y - to[f][1]));
}
const likely = new Map();
/**
 * The mark of a pillow whose cuts' history is not known, as an address has it: its cone points say which steps are odd and which even, and of all marks that fit, it is the one that draws the pattern out the
 * least from where the square pillow has it. By the Length and Twist, that is, which such a cut has as it comes out of the square pillow, and not by those that he has slid it to: else the cut would be
 * another on the shape when he comes back to it by its address. (It was at 60 of 165 places of the two sliders: a level cut came back winding round the pillow. A reader found it, Thu 24 Dec 2026)
 */
export function markOf(st) {
  const word = `${st.pair}.${st.other}`;
  if (likely.has(word)) return likely.get(word);
  const [p, q] = st.pair, { w, s, h } = stepsOf((p + q) % 2 ? { len: 2, tw: 0 } : { len: 2 * Math.SQRT2, tw: p < q ? 0.25 : -0.25 }), [x, y] = conesOf(st)[0];
  let best = [1, 0, 0, 1, x, y], least = Infinity;
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) for (let d = -4; d <= 4; d++) {
    if (a * d - b * c !== 1 || !isMark(st, [a, b, c, d, x, y])) continue;
    const m = [a * w + c * s, b * w + d * s, c * h, d * h], cost = m.reduce((q, v) => q + v * v, 0) + 1e-6 * ((m[0] - 1) ** 2 + m[1] ** 2 + m[2] ** 2 + (m[3] - 1) ** 2);
    if (cost < least - 1e-12) { least = cost; best = [a, b, c, d, x, y]; }
  }
  likely.set(word, best);
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
export const piecesFlat = (st) => (st.vis ? [{ ends: [{ f: st.pair[0] }, { f: st.pair[1] }, { c: 1 }] }, { ends: [{ f: st.other[0] }, { f: st.other[1] }, { c: 1 }] }] : [{ ends: [0, 1, 2, 3].map((f) => ({ f })) }]);

export function canCutFlat(st, x, y) {
  if (!x || !y) return { ok: false, why: 'pick two features' };
  if (x.f === undefined || y.f === undefined) return { ok: false, why: st.vis ? 'both pieces are pairs of pants already: nothing is left to cut' : 'pick two cone points' };
  if (x.f === y.f) return { ok: false, why: 'pick two different features' };
  if (st.vis) return { ok: false, why: 'both pieces are pairs of pants already: nothing is left to cut' };
  return { ok: true };
}

/** Two arcs are equally long where they part by less than EVEN, and turn alike, as two Twists are alike, where they part by less than ALIKE: an address has five decimals of a Length and of a Twist (carve.js has the same). */
const EVEN = 1e-4, ALIKE = 1e-3;
/** The shortest arc between the cone points x and y (model coordinates of its two ends), over all copies of y. */
function arcFlat(st, x, y) {
  const m = modelOf(st), a = m.pts[x], turn = (b) => Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
  let best = null;
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
    const b = copyOf(m, y, i, j), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // of equal arcs, the one that turns least from the +x direction of the model, and of two that turn alike the first (a rule, so that the choice is steady. Until Fri 25 Dec 2026 the last digits chose, and once 2222 had been
    // cut, joined and loaded again it offered the other of its two loops, and Cut went along that one)
    if (!best || d < best.d - EVEN || (d < best.d + EVEN && turn(b) < turn(best.b) - ALIKE)) best = { a, b, d };
  }
  return best;
}

export function findArcFlat(st, x, y) {
  const can = canCutFlat(st, x, y);
  if (!can.ok) throw new Error(can.why);
  const A = arcFlat(st, x.f, y.f), V = st.view, len = 2 * A.d;
  const a = apply(V, [A.a[0], A.a[1], 1]), b = apply(V, [A.b[0], A.b[1], 1]);
  return { a, b, d: A.d, len, model: A, tooLong: len > FLAT_LEN_MAX + 1e-9 };
}

/** Cut round x and y: the pattern does not move; the pillow is now described from the fold that joins x to y. */
export function cutFlat(st0, x, y) {
  const A = findArcFlat(st0, x, y), m = modelOf(st0), st = cloneFlat(st0);
  if (A.tooLong) throw new Error('these two are too far apart: the cut round them would be ' + A.len.toFixed(1) + ' long (this page goes to ' + FLAT_LEN_MAX + ')');
  st.born = (st0.born || 0) + 1; st.vis = st.born;
  // (the cut that is there already, asked for by its other two points, or by the same two the other way round: it is shown, and the pillow goes on as it was told. Until Fri 25 Dec 2026 it was told from those points then:
  // its halves changed places, and with them the colours of the figure and of the pattern, and an assignment of "Time + Color", which goes by the pair that the pillow is told from, was lost)
  if (Math.abs(A.len - st0.len) < 1e-9 && st0.pair.includes(x.f) === st0.pair.includes(y.f)) return { st, id: 1, fresh: false };
  const a = A.model.a, b = A.model.b, e = [(b[0] - a[0]) / A.d, (b[1] - a[1]) / A.d], nrm = [-e[1], e[0]];
  const rest = [0, 1, 2, 3].filter((f) => f !== x.f && f !== y.f);
  // the new frame: its origin at a, its x axis along the arc. The other two cone points: their copies in the next row up.
  const L = 2 * A.d, h = AREA / L;
  const rowOf = (f) => {
    let best = null;
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const b = copyOf(m, f, i, j), q = [b[0] - a[0], b[1] - a[1]];
      const hh = q[0] * nrm[0] + q[1] * nrm[1], s = q[0] * e[0] + q[1] * e[1];
      if (Math.abs(hh - h) > 1e-6 * (1 + h)) continue;
      const tw = wrapTw(s / L);
      if (!best || Math.abs(tw) < Math.abs(best) - 1e-9) best = tw;
    }
    return best;
  };
  const t0 = rowOf(rest[0]), t1 = rowOf(rest[1]);
  if (t0 === null || t1 === null) throw new Error('flat: the far fold was not found');
  // the one nearer above the arc's start comes first
  const first = Math.abs(t0) <= Math.abs(t1) + ALIKE ? 0 : 1;
  st.pair = [x.f, y.f]; st.other = [rest[first], rest[1 - first]];
  st.len = L; st.tw = first === 0 ? t0 : t1;
  st.view = mul(st0.view, [e[0], nrm[0], a[0], e[1], nrm[1], a[1], 0, 0, 1]);
  return { st, id: 1, fresh: true };
}
export function joinFlat(st0) { const st = cloneFlat(st0); st.vis = 0; return st; }

/**
 * How far the plane goes, by its own measure, for the place `at` of the picture that V shows to stay where it is while the Length and the Twist go from those of `was` to those of `now`: [x, y]. A slider stretches a flat pattern
 * evenly, so that a place of it is as many steps along its lattice as before. (Until Sun 27 Dec 2026 a Twist alone kept the picture's middle, and a Length the plane's own first point, which a hand may have slid far away.)
 */
export function shiftOf(V, at, was, now) {
  const det = V[0] * V[4] - V[1] * V[3], ax = at[0] - V[2], ay = at[1] - V[5], x = (V[4] * ax - V[1] * ay) / det, y = (V[0] * ay - V[3] * ax) / det;
  const k = now.len / was.len, up = (y * was.len) / AREA;
  return [x - k * x - up * now.len * ((now.tw || 0) - (was.tw || 0)), y - y / k];
}
/** The Length and the Twist of a flat surface as a slider sets them ({ len, tw }): what stands at the place `at` of the picture stays there. */
export function reshapeFlat(st, now, at = [0, 0]) {
  const was = { len: st.len, tw: st.tw };
  Object.assign(st, now);
  const shift = shiftOf(st.view, at, was, st);
  if (shift[0] || shift[1]) st.view = mul(st.view, move(...shift));
  st.heldAt = at;                      // (a piece of the fluid of a moment ago lies in the picture as this one does: fluid-domain-frame.js)
  return st;
}

/** Set the cut's length: within the page's range, or as far beyond it as the cut already stands (a cut is made as long as it comes out, and its slider must not snap it back into the range at the first touch). */
export const setLengthFlat = (st, len, at) => reshapeFlat(st, { len: Math.max(Math.min(FLAT_LEN_MIN, st.len), Math.min(Math.max(FLAT_LEN_MAX, st.len), len)) }, at);
export const setTwistFlat = (st, tw, at) => (Number.isFinite(tw) ? reshapeFlat(st, { tw: Math.max(-0.5, Math.min(0.5, tw)) }, at) : st);
export { wrapTw as wrapTwFlat };
