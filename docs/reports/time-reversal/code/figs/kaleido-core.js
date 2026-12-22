// kaleido-core.js — the hero figure's law, with no DOM, so that Node can run it against the app's own functions
// (code/kaleido-check.mjs). ∗442 at tc=t4.r1.0.r2:
//
//   - the values of its three walls, φ(a) = r1, φ(b) = 0, φ(c) = r2 at m = 4: the address read as the app reads it
//     (tcParse, tcImages; code/figs/kaleido-scroll.js holds what code/kaleido-scroll.mjs read from src/);
//   - every copy's value, by walking across the walls from the home copy: the copy across the wall s of a copy C has
//     the value v(C)·φ(s) (law.js valMul, the app's word for word);
//   - each copy's part of its round at the time s: q_v(s) = frac(ε_v (s/T − τ_v/m)) (law.js valTime; the Clocks'
//     clockPhase, src/clocks.js:828-831);
//   - the part of its scroll that is full: the Clocks' one-way wipe on the Clocks' own scroll (fillSpan, rungAt,
//     outlineAt and fillPoly of src/clocks.js, copied below);
//   - for each wall, the value w = v₂·v₁⁻¹ of the symmetry across it, and when its two sides show the same thing: a
//     wall that turns time round at the two moments τ_w T/2m and τ_w T/2m + T/2 (the fixed points of x ↦ −x + τ_w/m),
//     one that keeps time always if τ_w = 0.
import { valMul, valInv, valKey, valTime, permId, mod } from '../law.js';
import PIECE from './kaleido-scroll.js';

export { PIECE };
/** The period in seconds (TC_PERIOD), the parts of it in the address, and the generators' values φ(a), φ(b), φ(c). */
export const T = PIECE.period;
export const M = PIECE.m;
export const PHI = PIECE.images;
export const NAMES = PIECE.gens.map((g) => g.name);

const frac = (x) => x - Math.floor(x);

/** A value as the address writes it: r before the offset where it turns time round (r1, 3). */
export const valName = (v) => (v.r ? 'r' : '') + v.t;
/** Whether the copies of a value run their round backwards. */
export const isBack = (v) => !!(v && v.r);

/** Every value the generators' values give by products, the identity first: imageOf (src/tc-group.js:919-932). */
export function closeValues(images = PHI, m = M, cap = 96) {
  const n = images.length ? images[0].p.length : 1, id = { p: permId(n), t: 0 };
  const list = [id], seen = new Map([[valKey(id), 0]]);
  for (let h = 0; h < list.length; h++) {
    for (const g of images) {
      const v = valMul(list[h], g, m), key = valKey(v);
      if (seen.has(key)) continue;
      if (list.length >= cap) return null;
      seen.set(key, list.length);
      list.push(v);
    }
  }
  return { list, index: seen };
}

/** The part of its round (0 to 1) the copy of the value v is at, at the time s (seconds): the Clocks' clockPhase. */
export const phaseAt = (v, s, m = M, period = T) => frac(valTime(v, m, s / period));

/** How far apart two parts of the round are, the short way round (0 to ½). */
export const phaseGap = (a, b) => Math.abs(frac(a - b + 0.5) - 0.5);

// ---------------------------------------------------------------------------------------------------------------
// The Clocks' scroll and its one-way wipe (src/clocks.js:279-284 and 431-470, copied): the band fills from the foot
// of its stem to its eye in the first half of the round, and drains after itself, from the foot, in the second.

/** The stretch of the band that is full at the part `ph` of the period, as shares of its length: [from, to]. */
export function fillSpan(ph) {
  const q = frac(ph);
  return q < 0.5 ? [0, 2 * q] : [2 * q - 1, 1];
}

/** Where on the scroll's ladder the distance `level` along the band is: a rung's number, or a place between two. */
function rungAt(S, level) {
  const rl = S.rl, last = rl.length - 1;
  if (!(level > 0)) return 0;
  if (level >= S.total) return last;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rl[mid] <= level) lo = mid; else hi = mid; }
  return lo + (level - rl[lo]) / (rl[lo + 1] - rl[lo]);
}

/** The point of the outline at the place s round it (a point's number, or a place between two; counted round). */
function outlineAt(S, s) {
  const n = S.n, i = Math.floor(s), t = s - i, a = S.poly[((i % n) + n) % n];
  if (!(t > 0)) return a;
  const b = S.poly[(((i + 1) % n) + n) % n];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** The full part of the home copy's scroll at the part `ph` of its round, as a polygon of the plane ([] if empty). */
export function fillPoly(ph, S = PIECE.scroll) {
  const [f0, f1] = fillSpan(ph), out = [];
  if (!(f1 - f0 > 1e-6)) return out;
  const span = [rungAt(S, f0 * S.total), rungAt(S, f1 * S.total)];
  const run = (a, b) => {
    out.push(outlineAt(S, a));
    for (let i = Math.floor(a) + 1; i < b; i++) out.push(outlineAt(S, i));
    if (b > a) out.push(outlineAt(S, b));
  };
  run(S.tip + span[0], S.tip + span[1]);
  run(S.tip - span[1], S.tip - span[0]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The copies. A motion of the plane is [a, b, c, d, e, f]: x' = a x + b y + c, y' = d x + e y + f (the first two rows
// of the app's 3 × 3 matrices).

export const apply = (A, p) => [A[0] * p[0] + A[1] * p[1] + A[2], A[3] * p[0] + A[4] * p[1] + A[5]];
/** First B, then A. */
export const compose = (A, B) => [
  A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2],
  A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5],
];
const ID = [1, 0, 0, 0, 1, 0];

/**
 * The home copy of the piece: its corners (named by the two walls that meet there: 'ac', 'ab', 'bc'), and its walls
 * a, b, c in code order, each with the two corners it joins and the motion across it (the generator).
 */
export const HOME = (() => {
  const C = PIECE.corners, keys = Object.keys(C);
  const walls = PIECE.gens.map((g) => {
    const ends = keys.filter((k) => k.includes(g.name));
    return { name: g.name, R: g.M, ends: ends.map((k) => C[k].at), corners: ends };
  });
  const pts = keys.map((k) => C[k].at);
  const centre = [(pts[0][0] + pts[1][0] + pts[2][0]) / 3, (pts[0][1] + pts[1][1] + pts[2][1]) / 3];
  return { corners: C, keys, walls, centre, poly: pts };
})();

/**
 * When the two sides of a wall show the same thing, for the value w of the symmetry across it: a wall that turns
 * time round twice a period, at τ_w T/2m and τ_w T/2m + T/2; one that keeps time always if τ_w = 0, else never.
 */
export function wallMoments(w, m = M, period = T) {
  if (w.r) { const s1 = mod((w.t * period) / (2 * m), period / 2); return { kind: 'twice', times: [s1, s1 + period / 2] }; }
  return { kind: w.t === 0 ? 'always' : 'never', times: [] };
}

/**
 * The copies of the piece whose middles lie within `box` ({ x0, x1, y0, y1 }, the plane's units, widened by `pad`),
 * by walking across walls from the home copy: [{ A, v, name, back, odd, centre, corners }], the home copy first.
 * And the walls of those copies, each once: { type, P, Q, i (the copy it was found from), v1, v2, w, moments }.
 * `conflicts`: copies reached by two walks with two different values (none where the values fit the group).
 */
export function tiling(box, images = PHI, m = M, { pad = 2.5, most = 5000 } = {}) {
  const key = (p) => Math.round(p[0] * 1e4) + ':' + Math.round(p[1] * 1e4);
  const n = images.length ? images[0].p.length : 1, id = { p: permId(n), t: 0 };
  const near = (c) => c[0] >= box.x0 - pad && c[0] <= box.x1 + pad && c[1] >= box.y0 - pad && c[1] <= box.y1 + pad;
  const make = (A, v) => ({
    A, v, name: valName(v), back: isBack(v), odd: A[0] * A[4] - A[1] * A[3] < 0,
    centre: apply(A, HOME.centre), corners: Object.fromEntries(HOME.keys.map((k) => [k, apply(A, HOME.corners[k].at)])),
  });
  const copies = [make(ID, id)], at = new Map([[key(copies[0].centre), 0]]), walls = new Map(), conflicts = [];
  for (let h = 0; h < copies.length; h++) {
    const C = copies[h];
    HOME.walls.forEach((W, i) => {
      const A = compose(C.A, W.R), v = valMul(C.v, images[i], m), c = apply(A, HOME.centre), k = key(c);
      const P = apply(C.A, W.ends[0]), Q = apply(C.A, W.ends[1]), wk = key([(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2]);
      if (!walls.has(wk)) {
        const w = valMul(v, valInv(C.v, m), m);
        walls.set(wk, { type: W.name, P, Q, i: h, v1: C.v, v2: v, w, moments: wallMoments(w, m) });
      }
      if (at.has(k)) {
        const j = at.get(k);
        if (valKey(copies[j].v) !== valKey(v)) conflicts.push({ at: c, had: valName(copies[j].v), got: valName(v) });
        return;
      }
      if (!near(c) || copies.length >= most) return;
      at.set(k, copies.length);
      copies.push(make(A, v));
    });
  }
  return { copies, walls: [...walls.values()], conflicts };
}

/**
 * The middle of the largest disc of the home piece that touches neither the scroll nor a wall, near the corner
 * `corner` ('ac', 'ab' or 'bc'), and its radius: where the figure writes a copy's direction and name. (A grid of
 * the piece, `step` apart; distances to the scroll's outline and to the three walls.)
 */
/** How far the point p of the home piece is from its scroll's outline. */
export function toScroll(p) {
  const poly = PIECE.scroll.poly;
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L)) : 0;
    d = Math.min(d, Math.hypot(a[0] + t * ex - p[0], a[1] + t * ey - p[1]));
  }
  return d;
}

/**
 * The point of home's wall `name` farthest from the scroll, between the shares `lo` and `hi` of the way from the
 * wall's first corner to its second: where the figure writes the wall's name.
 */
export function wallSpot(name, lo = 0.2, hi = 0.8, n = 40) {
  const W = HOME.walls.find((w) => w.name === name), [P, Q] = W.ends;
  let best = { at: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], r: -1 };
  for (let i = 0; i <= n; i++) {
    const t = lo + ((hi - lo) * i) / n, p = [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])], r = toScroll(p);
    if (r > best.r) best = { at: p, r };
  }
  return best;
}

export function freeSpot(corner = 'ac', step = 0.02, within = 1) {
  const poly = PIECE.scroll.poly, at = HOME.corners[corner].at;
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) c = !c;
    }
    return c;
  };
  // (a wall's line through its two corners; the side the piece is on is where the third corner is)
  const lines = HOME.walls.map((W) => {
    const [P, Q] = W.ends, other = HOME.poly.find((p) => p !== P && p !== Q) || HOME.centre;
    const nx = -(Q[1] - P[1]), ny = Q[0] - P[0], l = Math.hypot(nx, ny), sg = Math.sign((other[0] - P[0]) * nx + (other[1] - P[1]) * ny);
    return (p) => (sg * ((p[0] - P[0]) * nx + (p[1] - P[1]) * ny)) / l;
  });
  const xs = HOME.poly.map((p) => p[0]), ys = HOME.poly.map((p) => p[1]);
  let best = { at: HOME.centre, r: 0 };
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
    const p = [x, y];
    if (Math.hypot(x - at[0], y - at[1]) > within) continue;
    const w = Math.min(...lines.map((f) => f(p)));
    if (!(w > 0) || inside(x, y)) continue;
    const r = Math.min(w, toScroll(p));
    if (r > best.r) best = { at: p, r };
  }
  return best;
}

/** The phase table: for each value (in imageOf's order) its part of the round at each of the times (seconds). */
export function phaseTable(times, images = PHI, m = M) {
  return closeValues(images, m).list.map((v) => ({ name: valName(v), back: isBack(v), phases: times.map((s) => phaseAt(v, s, m)) }));
}
