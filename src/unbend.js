// unbend.js — a sheet of triangles between two places of its points, closed and open, by undoing its bends.
//
// Every triangle has one turn that carries it from where it stands closed to where it lies open, and is stretched a little on the way.
// Neighbours have nearly the same turn. So the way from the one to the other is this: at the share s every triangle has made the
// share s of its own turn, its sides are so far between their two lengths, and the points are laid so that all triangles fit together as
// well as they can (least squares: one linear system, whose matrix is the same at every s). Nothing swells into another shape on the way, no two leaves are
// pressed into one plane, and what is a sheet stays one: it unrolls. (Until 23 Dec 2026 each kind of surface had a fold of its own; his
// words of that evening: "I want to make sure that the patterns are consistent and also maybe redo the unfolding animations to be more
// pretty".)
//
//   unbendOf({ closed, open, tri, root, alone }, rest)  in steps (in-steps.js)  -> { at(s, out, every), n, most, jump, arms, size }
//        closed, open   the points, three numbers each (Float64Array)
//        root           the triangle that stays about where it is: the turns are counted from it out
//        alone          no part of the sheet turns before the rest, though neighbours' turns differ by a whole one; arms: some do (unbend-arms.js)
//        at(s, out, every)   the points at s (0 closed, 1 open) in `out`, a Float32Array; every: 1 all of them, k each k-th and no other
//        most           the largest turn of a triangle (radians); jump: the largest difference between two neighbours'
//   createUnbend(…)     the same at once
//
// Some places of the way are solved for once, and each frame is drawn between them. Pure: no DOM, no GL.

import { whole } from './in-steps.js';
import { matesOf } from './open-mates.js';
import { PARTED, armsOf } from './unbend-arms.js';

const TAU = 2 * Math.PI;
/** No triangle turns farther than this, radians, between two places of the way that are solved for: a cubic through four of them is then right to a third of a pixel. So many there are at least, and at most. */
const STRIDE = 0.27, FEWEST = 9, MOST = 21;
/** Over a side where the sheet bends by more than a quarter turn, the way is as long as over so many others. */
const ASKEW = 120;
/** A part of the sheet of so few points is ordered as it comes. */
const LEAF = 12;
/** So many products of numbers are done between two looks at the clock. */
const LOT = 3e4;
/** How much it counts that the border bends on its way as it does at the two ends, where a side of a triangle counts one. */
const HELD = 30;
/** A bend of more than this at either end, radians, is a corner, and is not held. Where the turns about a point differ by more than UNLIKE from their mean, as at the tip of a horn, they have none to speak of: only a line that is all but straight there is held, which is so however it is turned. */
const CORNER = 0.5, UNLIKE = 1, STRAIGHT = 0.12;

// ---- the matrix ----------------------------------------------------------------------------------------------------------

/** Where a part of the points is halved: near the middle one of their values `v` (of the points `part`), between `from` and `to`. */
function middleOf(part, v, from, to) {
  // (by how many there are in each of many like stretches; where nearly all are in one of them, by putting them in order)
  const N = 256, many = new Int32Array(N), k = (N * (1 - 1e-9)) / (to - from), half = part.length / 2;
  for (const i of part) many[Math.floor((v(i) - from) * k)]++;
  let sum = 0, best = 0, least = Infinity;
  for (let i = 0; i < N; i++) { sum += many[i]; const off = Math.abs(sum - half); if (off < least) { least = off; best = i + 1; } }
  return least < 0.2 * part.length ? from + best / k : Float64Array.from(part, v).sort()[part.length >> 1];
}

/** The points in the order in which the matrix is taken apart: the two halves of the sheet first, then the line of points between them, each half so in its turn. */
function* halved(n, start, near, xy, rest) {
  const order = new Int32Array(n), side = new Uint8Array(n), all = Int32Array.from({ length: n }, (_, i) => i);
  let end = n;
  // (the last places are given out first)
  const stack = [all];
  while (stack.length) {
    const part = stack.pop();
    if (part.length <= LEAF) { for (const i of part) order[--end] = i; continue; }
    yield* rest();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of part) { const x = xy[2 * i], y = xy[2 * i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const k = x1 - x0 >= y1 - y0 ? 0 : 1, mid = middleOf(part, (i) => xy[2 * i + k], k ? y0 : x0, k ? y1 : x1);
    let low = 0;
    for (const i of part) { const s = xy[2 * i + k] < mid ? 1 : 2; side[i] = s; if (s === 1) low++; }
    if (!low || low === part.length) { for (const i of part) { order[--end] = i; side[i] = 0; } continue; }
    const a = new Int32Array(low), b = new Int32Array(part.length - low);
    let la = 0, lb = 0;
    for (const i of part) {
      if (side[i] === 2) { b[lb++] = i; continue; }
      let between = false;
      for (let p = start[i]; p < start[i + 1]; p++) if (side[near[p]] === 2) { between = true; break; }
      if (between) order[--end] = i; else a[la++] = i;
    }
    for (const i of part) side[i] = 0;
    stack.push(a.subarray(0, la), b);
  }
  return order;
}

/** The factor of a symmetric matrix, in steps: by rows, each from the ones that reach it in the tree of what depends on what (Davis, "Direct Methods for Sparse Linear Systems", section 4). */
export function* factorOf(n, start, near, value, diag, xy, rest) {
  const order = yield* halved(n, start, near, xy, rest), at = new Int32Array(n);
  for (let k = 0; k < n; k++) at[order[k]] = k;
  // the part above the diagonal, by columns, in that order
  const Cp = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) { const v = order[k]; let c = 0; for (let p = start[v]; p < start[v + 1]; p++) if (at[near[p]] < k) c++; Cp[k + 1] = Cp[k] + c; if (!(k & 511)) yield* rest(); }
  const Ci = new Int32Array(Cp[n]), Cx = new Float64Array(Cp[n]);
  for (let k = 0, q = 0; k < n; k++) { const v = order[k]; for (let p = start[v]; p < start[v + 1]; p++) { const i = at[near[p]]; if (i < k) { Ci[q] = i; Cx[q++] = value[p]; } } if (!(k & 511)) yield* rest(); }
  const parent = new Int32Array(n).fill(-1), up = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) { for (let p = Cp[k]; p < Cp[k + 1]; p++) for (let i = Ci[p]; i !== -1 && i < k;) { const next = up[i]; up[i] = k; if (next === -1) parent[i] = k; i = next; } if (!(k & 511)) yield* rest(); }
  const mark = new Int32Array(n).fill(-1), stack = new Int32Array(n), count = new Int32Array(n + 1);
  /** The columns that row k has something in, from `top` on in `stack`. */
  function reach(k) {
    let top = n;
    mark[k] = k;
    for (let p = Cp[k]; p < Cp[k + 1]; p++) {
      let len = 0;
      for (let i = Ci[p]; mark[i] !== k; i = parent[i]) { stack[len++] = i; mark[i] = k; }
      while (len > 0) stack[--top] = stack[--len];
    }
    return top;
  }
  for (let k = 0; k < n; k++) { for (let t = reach(k); t < n; t++) count[stack[t]]++; if (!(k & 127)) yield* rest(); }
  const Lp = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) Lp[k + 1] = Lp[k] + count[k];
  const Li = new Int32Array(Lp[n]), Lx = new Float64Array(Lp[n]), D = new Float64Array(n), put = Lp.slice(0, n), x = new Float64Array(n);
  mark.fill(-1);
  yield* rest();
  let done = 0;
  for (let k = 0; k < n; k++) {
    if (done > LOT) { done = 0; yield* rest(); }
    const top = reach(k);
    for (let p = Cp[k]; p < Cp[k + 1]; p++) x[Ci[p]] = Cx[p];
    let d = diag[order[k]];
    for (let t = top; t < n; t++) {
      const i = stack[t], xi = x[i], l = xi * D[i];
      x[i] = 0;
      done += put[i] - Lp[i] + 8;
      for (let p = Lp[i], e = put[i]; p < e; p++) x[Li[p]] -= Lx[p] * xi;
      d -= l * xi;
      const p = put[i]++;
      Li[p] = k; Lx[p] = l;
    }
    D[k] = 1 / d;                                     // (L with ones on its diagonal, and the inverse of what stands between L and its mirror)
  }
  const y = new Float64Array(3 * n);
  return {
    size: Lp[n],
    /** The three systems with the right sides b (three numbers a point), in steps; their answers in `out`. */
    * solve(b, out) {
      for (let k = 0; k < n; k++) { const v = 3 * order[k]; y[3 * k] = b[v]; y[3 * k + 1] = b[v + 1]; y[3 * k + 2] = b[v + 2]; }
      for (let k = 0; k < n; k++) { const a = y[3 * k], c = y[3 * k + 1], d = y[3 * k + 2]; for (let p = Lp[k]; p < Lp[k + 1]; p++) { const i = 3 * Li[p], l = Lx[p]; y[i] -= l * a; y[i + 1] -= l * c; y[i + 2] -= l * d; } if (!(k & 511)) yield* rest(); }
      for (let k = n - 1; k >= 0; k--) { let a = y[3 * k] * D[k], c = y[3 * k + 1] * D[k], d = y[3 * k + 2] * D[k]; for (let p = Lp[k]; p < Lp[k + 1]; p++) { const i = 3 * Li[p], l = Lx[p]; a -= l * y[i]; c -= l * y[i + 1]; d -= l * y[i + 2]; } y[3 * k] = a; y[3 * k + 1] = c; y[3 * k + 2] = d; if (!(k & 511)) yield* rest(); }
      for (let k = 0; k < n; k++) { const v = 3 * order[k]; out[v] = y[3 * k]; out[v + 1] = y[3 * k + 1]; out[v + 2] = y[3 * k + 2]; }
      return out;
    },
  };
}

// ---- the triangles -------------------------------------------------------------------------------------------------------

/** A triangle whose height is less than this share of its longest side says nothing of how the sheet turns. */
const THIN = 0.004;

/** The frame of a triangle: e along its first side, f across it in its plane, m its normal; and its corners there, (0, 0), (x1, 0), (x2, y2). */
function frameOf(P, a, b, c, F) {
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
  const two = Math.hypot(mx, my, mz), l = Math.hypot(ux, uy, uz) || 1e-300, k = 1 / (two || 1e-300);
  mx *= k; my *= k; mz *= k;
  const ex = ux / l, ey = uy / l, ez = uz / l, fx = my * ez - mz * ey, fy = mz * ex - mx * ez, fz = mx * ey - my * ex;
  F[0] = ex; F[1] = fx; F[2] = mx; F[3] = ey; F[4] = fy; F[5] = my; F[6] = ez; F[7] = fz; F[8] = mz;
  F[9] = l; F[10] = vx * ex + vy * ey + vz * ez; F[11] = vx * fx + vy * fy + vz * fz;
  // (how far from a line it is: its height over its longest side)
  F[12] = two / Math.max(1e-300, l * l, vx * vx + vy * vy + vz * vz, (vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2);
  return F;
}

/** The turn that carries each triangle from where it stands closed to where it lies open, but for how it is stretched, in steps: R, nine numbers each; thin: those that have none to speak of. */
export function* turnsOf(closed, open, tri, rest) {
  const m = tri.length / 3, R = new Float64Array(9 * m), thin = new Uint8Array(m), p = new Float64Array(13), q = new Float64Array(13);
  for (let f = 0; f < m; f++) {
    if (!(f & 127)) yield* rest();
    const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2];
    frameOf(closed, a, b, c, p); frameOf(open, a, b, c, q);
    if (!(p[12] >= THIN && q[12] >= THIN)) { thin[f] = 1; continue; }
    const j00 = q[9] / p[9], j01 = (q[10] - j00 * p[10]) / p[11], j11 = q[11] / p[11], phi = Math.atan2(-j01, j00 + j11), co = Math.cos(phi), si = Math.sin(phi);
    // open frame · the turn in the plane · closed frame, turned round
    for (let i = 0; i < 3; i++) {
      const e = q[3 * i], g = q[3 * i + 1], h = q[3 * i + 2], x = e * co + g * si, y = g * co - e * si;
      for (let k = 0; k < 3; k++) R[9 * f + 3 * i + k] = x * p[3 * k] + y * p[3 * k + 1] + h * p[3 * k + 2];
    }
  }
  return { R, thin };
}

/** The turn R (nine numbers from o on, row by row) as an axis times its angle: of all the angles that name it, the one nearest to the turn `near`. */
function turnVector(R, o, near, out) {
  const c = Math.max(-1, Math.min(1, (R[o] + R[o + 4] + R[o + 8] - 1) / 2)), a = Math.acos(c);
  let x = R[o + 7] - R[o + 5], y = R[o + 2] - R[o + 6], z = R[o + 3] - R[o + 1], l = Math.hypot(x, y, z);
  if (l > 1e-7) { x /= l; y /= l; z /= l; } else if (c < 0) {
    const i = R[o] >= R[o + 4] && R[o] >= R[o + 8] ? 0 : R[o + 4] >= R[o + 8] ? 1 : 2;
    x = R[o + i] + (i === 0); y = R[o + 3 + i] + (i === 1); z = R[o + 6 + i] + (i === 2);
    l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
  } else { l = Math.hypot(near[0], near[1], near[2]); if (l > 1e-9) { x = near[0] / l; y = near[1] / l; z = near[2] / l; } else { x = y = 0; z = 1; } }
  const th = a + TAU * Math.round((near[0] * x + near[1] * y + near[2] * z - a) / TAU);
  out[0] = x * th; out[1] = y * th; out[2] = z * th;
  return out;
}

/** The way of a sheet between the places `made` of its points, evenly spaced along it. */
function wayBetween(made, n) {
  const keys = made.length;
  return function at(s, out = new Float32Array(3 * n), every = 1) {
    const u = Math.max(0, Math.min(1, s)) * (keys - 1), k = Math.min(keys - 2, Math.floor(u)), t = u - k, B = made[k], D = made[k + 1];
    if (every === 1 && t === 0) { out.set(B); return out; }
    if (every === 1 && t === 1) { out.set(D); return out; }
    // a cubic through the two before and the two after; at an end the way goes on as it came
    const A = made[k - 1], E = made[k + 2], t2 = t * t, t3 = t2 * t;
    const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
    // (how much each of the four counts: h1 and h3 are what the speeds at B and at D add, and those are told by the places on both sides, or by three on one)
    const a = A ? (E ? 0 : h3 / 2) - h1 / 2 : 0, e = E ? (A ? 0 : -h1 / 2) + h3 / 2 : 0, b = h0 - h1 * (A ? 0 : E ? 1.5 : 1) - h3 * (E ? 0.5 : A ? 2 : 1), d = h2 + h1 * (A ? 0.5 : E ? 2 : 1) + h3 * (E ? 0 : A ? 1.5 : 1), P = A || B, Q = E || D;
    for (let i = 0; i < 3 * n; i += 3 * every) for (let j = i; j < i + 3; j++) out[j] = a * P[j] + b * B[j] + d * D[j] + e * Q[j];
    return out;
  };
}

/**
 * Each triangle's turn as an axis times its angle, three numbers each, counted out from the root over the sheet; the largest of them, and the largest difference between two neighbours'.
 * A turn is told but for full ones, and taken to be the one nearest to that of the neighbour before it. So the way to a triangle is the shortest there is, but goes round a
 * place where the sheet stands askew: got through one small triangle that is turned over, all that lies beyond it would turn the other way round.
 * (Round the end of a line along which a cross-cap passes through itself the turns do not close up, whichever way they are told: there a line stays where neighbours differ by a full
 * one, and the shortest ways leave it where it is short, from that end away from the root)
 */
function* countedOut({ R, thin }, tri, n, root, rest) {
  const m = tri.length / 3, W = new Float64Array(3 * m), mates = yield* matesOf(tri, n, rest), seen = new Uint8Array(m), v = [0, 0, 0], r = [0, 0, 0];
  // (the sides yet to go over, in rows by how far it is to beyond them: the rows are used again and again)
  const first = new Int32Array(ASKEW + 1).fill(-1), last = new Int32Array(ASKEW + 1).fill(-1), next = new Int32Array(3 * m).fill(-1);
  let most = 0, jump = 0, far = 0, wait = 0, done = 0;
  const reach = (f) => {
    seen[f] = 1;
    most = Math.max(most, Math.hypot(W[3 * f], W[3 * f + 1], W[3 * f + 2]));
    for (let x = 3 * f; x < 3 * f + 3; x++) {
      if (mates[x] < 0) continue;
      const g = Math.floor(mates[x] / 3);
      if (seen[g]) continue;
      // (the sum of the products of two turns' numbers is one and twice the cosine of the turn between the two)
      let same = 1;
      if (!thin[g]) { same = 0; for (let i = 0; i < 9; i++) same += R[9 * f + i] * R[9 * g + i]; }
      const row = (far + (same > 2.4 ? 1 : same > 1 ? 8 : ASKEW)) % (ASKEW + 1);
      if (last[row] < 0) first[row] = x; else next[last[row]] = x;
      last[row] = x; wait++;
    }
  };
  for (let begin = root; begin >= 0; begin = seen.indexOf(0)) {
    if (!thin[begin]) { turnVector(R, 9 * begin, [0, 0, 0], v); W.set(v, 3 * begin); }
    reach(begin);
    while (wait) {
      const row = far % (ASKEW + 1), x = first[row];
      if (x < 0) { far++; continue; }
      first[row] = next[x]; if (first[row] < 0) last[row] = -1;
      wait--;
      const f = Math.floor(x / 3), g = Math.floor(mates[x] / 3);
      if (seen[g]) continue;
      if (!(done++ & 127)) yield* rest();
      r[0] = W[3 * f]; r[1] = W[3 * f + 1]; r[2] = W[3 * f + 2];
      // (one that is as good as a line turns as the one before it, and what comes after it is told by that)
      if (thin[g]) { W.set(r, 3 * g); for (let i = 0; i < 9; i++) R[9 * g + i] = R[9 * f + i]; } else { turnVector(R, 9 * g, r, v); W.set(v, 3 * g); }
      reach(g);
    }
  }
  for (let f = 0; f < m; f++) {
    for (let k = 0; k < 3; k++) { const x = mates[3 * f + k], g = x < 0 ? -1 : Math.floor(x / 3); if (g > f && !thin[f] && !thin[g]) jump = Math.max(jump, Math.hypot(W[3 * f] - W[3 * g], W[3 * f + 1] - W[3 * g + 1], W[3 * f + 2] - W[3 * g + 2])); }
    if (!(f & 511)) yield* rest();
  }
  return { W, most, jump };
}

/** The vector (x, y, z) turned round w (an axis times its angle) by the share s of it. */
function turnedBy(w, o, s, x, y, z, out) {
  const l = Math.hypot(w[o], w[o + 1], w[o + 2]), k = l || 1, a = w[o] / k, b = w[o + 1] / k, c = w[o + 2] / k, co = Math.cos(s * l), si = Math.sin(s * l), d = (1 - co) * (a * x + b * y + c * z);
  out[0] = co * x + si * (b * z - c * y) + d * a; out[1] = co * y + si * (c * x - a * z) + d * b; out[2] = co * z + si * (a * y - b * x) + d * c;
  return out;
}

/**
 * The border held to its own bends. A cut runs as near as a hair along a row of the closed figure's points, and leaves slivers beside it that tell next to nothing of how the sheet turns: they drew the cut's line to and
 * fro on its way, by up to a hundredth of the figure's size (the cusp's horn on ∞∗∞, a quarter of the way), where closed and flat it is one smooth line. So each point of the border is to stand off the line between the one
 * before it and the one after it as it does at the two ends: so much of the one and so much of the other, turned with the sheet about it.
 *   first, then   the two turns that a triangle makes, one after the other (unbend-arms.js); first: null where there is one alone
 *   -> [{ a, b, c, k, first, then, shut, flat }]: b between a and c, at the share k of the line between them; its two turns; how far off that line it is closed, and flat with the turns undone
 */
function* rimOf({ closed, open, tri, n }, first, then, rest) {
  const mates = yield* matesOf(tri, n, rest), before = new Int32Array(n).fill(-1), after = new Int32Array(n).fill(-1), many = new Uint8Array(n), out = [], m = tri.length / 3;
  for (let x = 0; x < 3 * m; x++) if (mates[x] < 0) { const a = tri[x], b = tri[x % 3 === 2 ? x - 2 : x + 1]; after[a] = b; before[b] = a; many[a]++; many[b]++; }
  yield* rest();
  // how the sheet turns about each of them: by the triangles there, each as much as it is large
  const mean = new Float64Array(6 * n), size = new Float64Array(n), off = new Float64Array(n), big = new Float64Array(m);
  const two = (P, a, b, c) => { const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); };
  for (let f = 0; f < m; f++) {
    if (!(f & 511)) yield* rest();
    if (!many[tri[3 * f]] && !many[tri[3 * f + 1]] && !many[tri[3 * f + 2]]) continue;
    const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2], w = big[f] = two(closed, a, b, c) + two(open, a, b, c);
    for (let k = 0; k < 3; k++) { const v = tri[3 * f + k]; size[v] += w; for (let i = 0; i < 3; i++) { if (first) mean[6 * v + i] += w * first[3 * f + i]; mean[6 * v + 3 + i] += w * then[3 * f + i]; } }
  }
  for (let v = 0; v < n; v++) if (size[v] > 0) for (let i = 6 * v; i < 6 * v + 6; i++) mean[i] /= size[v];
  for (let f = 0; f < m; f++) if (big[f]) for (let k = 0; k < 3; k++) {
    const v = tri[3 * f + k], o = 6 * v;
    off[v] += big[f] * (Math.hypot(then[3 * f] - mean[o + 3], then[3 * f + 1] - mean[o + 4], then[3 * f + 2] - mean[o + 5]) + (first ? Math.hypot(first[3 * f] - mean[o], first[3 * f + 1] - mean[o + 1], first[3 * f + 2] - mean[o + 2]) : 0));
  }
  yield* rest();
  const at = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], long = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), v = [0, 0, 0];
  /** Where on the way from A to C the point B is, by the two lengths; null where it bends by more than `most`, and where two of them are one point. */
  const shareOf = (P, a, b, c, most) => { const A = at(P, a), B = at(P, b), C = at(P, c), u = long(A, B), w = long(B, C), l = long(A, C); return u > 1e-9 && w > 1e-9 && (l * l - u * u - w * w) / (2 * u * w) > Math.cos(most) ? u / (u + w) : null; };
  for (let b = 0; b < n; b++) {
    const a = before[b], c = after[b], most = off[b] < UNLIKE * size[b] ? CORNER : STRAIGHT;
    if (many[b] !== 2 || a < 0 || c < 0 || a === c) continue;
    const p = shareOf(closed, a, b, c, most), q = shareOf(open, a, b, c, most);
    if (p === null || q === null) continue;
    const k = (p + q) / 2, from = (P) => [0, 1, 2].map((i) => P[3 * b + i] - (1 - k) * P[3 * a + i] - k * P[3 * c + i]), turn = mean.slice(6 * b, 6 * b + 6);
    turnedBy(turn, 3, -1, ...from(open), v); turnedBy(turn, 0, -1, ...v, v);
    out.push({ a, b, c, k, turn, shut: from(closed), flat: v.slice() });
    if (!(b & 255)) yield* rest();
  }
  return out;
}

export function* unbendOf({ closed, open, tri, root = 0, alone = false }, rest) {
  const n = closed.length / 3, m = tri.length / 3;
  // from closed to open: each triangle's turn, as a matrix and as a vector
  const turns = yield* turnsOf(closed, open, tri, rest), { W, most, jump } = yield* countedOut(turns, tri, n, root, rest), { thin } = turns;
  // (where a cross-cap's leaves turn away from one another they come first, and what is made evenly over the way is the turn of the sheet as a whole: unbend-arms.js)
  const arms = jump > PARTED && !alone ? yield* armsOf({ open, tri, W, R: turns.R }, turnVector, rest) : null, way = arms ? arms.body : W;

  // Each triangle's axis, and its turn from one place of the way to the next (its cosine and sine); the turn itself is made up out of those, place by place.
  const keys = arms ? MOST : Math.max(FEWEST, Math.min(MOST, 1 + Math.ceil(most / STRIDE))), axis = new Float64Array(3 * m), step = new Float64Array(2 * m), now = new Float64Array(2 * m);
  // The two sides from the first corner of each triangle: as they are closed, and as they are open with the whole turn undone. So much of the one and so much of the
  // other, turned by a share of the turn, is where they are between; and a triangle that has no size on one of the two (a horn at its tip) needs no more than that
  const A = new Float64Array(6 * m), O = new Float64Array(6 * m);
  // how much each side of a triangle counts: as its angle opposite says, at the shape it has half way
  const weight = new Float64Array(3 * m), count = new Int32Array(n + 1), P = new Float64Array(9);
  for (let f = 0; f < m; f++) {
    const w0 = W[3 * f], w1 = W[3 * f + 1], w2 = W[3 * f + 2], th = Math.hypot(w0, w1, w2), x = th ? w0 / th : 0, y = th ? w1 / th : 0, z = th ? w2 / th : 1, co = Math.cos(th), si = -Math.sin(th);
    const b0 = way[3 * f], b1 = way[3 * f + 1], b2 = way[3 * f + 2], by = Math.hypot(b0, b1, b2);
    axis[3 * f] = by ? b0 / by : 0; axis[3 * f + 1] = by ? b1 / by : 0; axis[3 * f + 2] = by ? b2 / by : 1; step[2 * f] = Math.cos(by / (keys - 1)); step[2 * f + 1] = Math.sin(by / (keys - 1)); now[2 * f] = 1;
    const a = 3 * tri[3 * f];
    for (let k = 0; k < 2; k++) {
      const b = 3 * tri[3 * f + 1 + k], o = 6 * f + 3 * k, p = open[b] - open[a], q = open[b + 1] - open[a + 1], s = open[b + 2] - open[a + 2], d = (1 - co) * (x * p + y * q + z * s);
      for (let i = 0; i < 3; i++) A[o + i] = closed[b + i] - closed[a + i];
      O[o] = co * p + si * (y * s - z * q) + d * x; O[o + 1] = co * q + si * (z * p - x * s) + d * y; O[o + 2] = co * s + si * (x * q - y * p) + d * z;
    }
    P[0] = P[1] = P[2] = 0;
    for (let i = 0; i < 6; i++) P[3 + i] = (A[6 * f + i] + O[6 * f + i]) / 2;
    for (let k = 0; k < 3; k++) {
      const o = 3 * k, u = 3 * ((k + 1) % 3), w = 3 * ((k + 2) % 3), a0 = P[u] - P[o], a1 = P[u + 1] - P[o + 1], a2 = P[u + 2] - P[o + 2], b0 = P[w] - P[o], b1 = P[w + 1] - P[o + 1], b2 = P[w + 2] - P[o + 2];
      weight[3 * f + k] = (thin[f] ? 1e-2 : 1) * Math.max(1e-2, Math.min(25, (a0 * b0 + a1 * b1 + a2 * b2) / Math.max(1e-12, Math.hypot(a1 * b2 - a2 * b1, a2 * b0 - a0 * b2, a0 * b1 - a1 * b0)))) / 2;
      count[tri[3 * f + (k + 1) % 3]]++; count[tri[3 * f + (k + 2) % 3]]++;
    }
    if (!(f & 127)) yield* rest();
  }
  const rim = yield* rimOf({ closed, open, tri, n }, arms && arms.first, way, rest);
  for (const { a, b, c } of rim) { count[a] += 2; count[b] += 2; count[c] += 2; }
  // the matrix, a row a point: twice listed neighbours are added up
  const from = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) from[i + 1] = from[i] + count[i];
  const put = from.slice(0, n), list = new Int32Array(from[n]), values = new Float64Array(from[n]), diag = new Float64Array(n), last = new Int32Array(n).fill(-1);
  for (let f = 0; f < m; f++) {
    for (let k = 0; k < 3; k++) {
      const i = tri[3 * f + (k + 1) % 3], j = tri[3 * f + (k + 2) % 3], w = weight[3 * f + k];
      list[put[i]] = j; values[put[i]++] = -w; list[put[j]] = i; values[put[j]++] = -w; diag[i] += w; diag[j] += w;
    }
    if (!(f & 511)) yield* rest();
  }
  const tied = (i, j, w) => { list[put[i]] = j; values[put[i]++] = w; list[put[j]] = i; values[put[j]++] = w; };
  for (const { a, b, c, k } of rim) { tied(a, b, HELD * (k - 1)); tied(b, c, -HELD * k); tied(a, c, HELD * k * (1 - k)); diag[a] += HELD * (1 - k) ** 2; diag[b] += HELD; diag[c] += HELD * k * k; }
  const start = new Int32Array(n + 1);
  let size = 0;
  for (let i = 0; i < n; i++) {
    const begins = size;
    for (let k = from[i]; k < from[i + 1]; k++) { const j = list[k]; if (last[j] >= begins) values[last[j]] += values[k]; else { last[j] = size; list[size] = j; values[size++] = values[k]; } }
    for (let k = begins; k < size; k++) last[list[k]] = -1;
    start[i + 1] = size;
    if (!(i & 511)) yield* rest();
  }
  // (held where the root is: the system says how the points lie to one another, and not where)
  const pin = tri[3 * root], hold = diag[pin];
  diag[pin] += hold;
  const xy = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) { if (!diag[i]) diag[i] = 1; xy[2 * i] = open[3 * i]; xy[2 * i + 1] = open[3 * i + 1]; }      // (a point of no triangle stays in the middle)
  const factor = yield* factorOf(n, start, list, values, diag, xy, rest);

  // The places of the way: its two ends are known.
  const b = new Float64Array(3 * n), x = new Float64Array(3 * n), v = [0, 0, 0], made = [Float32Array.from(closed)];
  for (let key = 1; key < keys - 1; key++) {
    const s = key / (keys - 1), D = arms && (yield* arms.at(s, A, O, rest));
    b.fill(0);
    for (let f = 0; f < m; f++) {
      const c0 = now[2 * f], s0 = now[2 * f + 1], c1 = step[2 * f], s1 = step[2 * f + 1], co = c0 * c1 - s0 * s1, si = s0 * c1 + c0 * s1, x0 = axis[3 * f], y0 = axis[3 * f + 1], z0 = axis[3 * f + 2], o = 6 * f;
      now[2 * f] = co; now[2 * f + 1] = si;
      // its two sides there: p and q
      const a0 = D ? D[o] : A[o] + s * (O[o] - A[o]), a1 = D ? D[o + 1] : A[o + 1] + s * (O[o + 1] - A[o + 1]), a2 = D ? D[o + 2] : A[o + 2] + s * (O[o + 2] - A[o + 2]), d = (1 - co) * (x0 * a0 + y0 * a1 + z0 * a2);
      const e0 = D ? D[o + 3] : A[o + 3] + s * (O[o + 3] - A[o + 3]), e1 = D ? D[o + 4] : A[o + 4] + s * (O[o + 4] - A[o + 4]), e2 = D ? D[o + 5] : A[o + 5] + s * (O[o + 5] - A[o + 5]), e = (1 - co) * (x0 * e0 + y0 * e1 + z0 * e2);
      const p0 = co * a0 + si * (y0 * a2 - z0 * a1) + d * x0, p1 = co * a1 + si * (z0 * a0 - x0 * a2) + d * y0, p2 = co * a2 + si * (x0 * a1 - y0 * a0) + d * z0;
      const q0 = co * e0 + si * (y0 * e2 - z0 * e1) + e * x0, q1 = co * e1 + si * (z0 * e0 - x0 * e2) + e * y0, q2 = co * e2 + si * (x0 * e1 - y0 * e0) + e * z0;
      // how each of its three sides pulls at its two ends
      const g0 = weight[3 * f], g1 = weight[3 * f + 1], g2 = weight[3 * f + 2], u = 3 * tri[3 * f], v = 3 * tri[3 * f + 1], w = 3 * tri[3 * f + 2];
      b[u] -= g1 * q0 + g2 * p0; b[u + 1] -= g1 * q1 + g2 * p1; b[u + 2] -= g1 * q2 + g2 * p2;
      b[v] += g0 * (p0 - q0) + g2 * p0; b[v + 1] += g0 * (p1 - q1) + g2 * p1; b[v + 2] += g0 * (p2 - q2) + g2 * p2;
      b[w] += g1 * q0 - g0 * (p0 - q0); b[w + 1] += g1 * q1 - g0 * (p1 - q1); b[w + 2] += g1 * q2 - g0 * (p2 - q2);
      if (!(f & 255)) yield* rest();
    }
    const share = arms ? arms.share(s) : s;
    for (const { a, b: q, c, k, turn, shut, flat } of rim) {
      turnedBy(turn, 0, share, ...shut.map((v, i) => v + share * (flat[i] - v)), v); turnedBy(turn, 3, s, ...v, v);
      for (let i = 0; i < 3; i++) { b[3 * q + i] += HELD * v[i]; b[3 * a + i] += HELD * (k - 1) * v[i]; b[3 * c + i] -= HELD * k * v[i]; }
    }
    for (let y = 0; y < 3; y++) b[3 * pin + y] += hold * ((1 - s) * closed[3 * pin + y] + s * open[3 * pin + y]);
    yield* factor.solve(b, x);
    made.push(Float32Array.from(x));
    yield* rest();
  }
  made.push(Float32Array.from(open));
  return { at: wayBetween(made, n), n, m, most, jump, arms: !!arms, keys, size: factor.size };
}

export const createUnbend = (sheet) => whole(unbendOf(sheet, function* () {}));
