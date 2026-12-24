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
//   createUnbend({ closed, open, tri, root })  -> { at(s, out), work(), ready, most, jump }
//        closed, open   the points, three numbers each (Float64Array)
//        root           the triangle that stays about where it is: the turns are counted from it out
//        at(s, out)     the points at s (0 closed, 1 open) in `out`, a Float32Array
//        work()         does a piece of what has to be done before (some ms); false when there is nothing left. at() does the rest itself
//        most           the largest turn of a triangle (radians); jump: the largest difference between two neighbours'
//
// KEYS of the way are solved for once, and each frame is drawn between them. Pure: no DOM, no GL.

const TAU = 2 * Math.PI;
/** So many places of the sheet are solved for. Between two of them no triangle makes more than some 12 degrees, and a cubic through four is right to a hundredth of a pixel. */
const KEYS = 17;
/** A part of the sheet of so few points is ordered as it comes. */
const LEAF = 12;

// ---- the matrix ----------------------------------------------------------------------------------------------------------

/** The points in the order in which the matrix is taken apart: the two halves of the sheet first, then the line of points between them, each half so in its turn. */
function halved(n, start, near, xy) {
  const order = new Int32Array(n), side = new Uint8Array(n), all = Int32Array.from({ length: n }, (_, i) => i);
  let end = n;
  // (the last places are given out first)
  const stack = [all];
  while (stack.length) {
    const part = stack.pop();
    if (part.length <= LEAF) { for (const i of part) order[--end] = i; continue; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of part) { const x = xy[2 * i], y = xy[2 * i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const k = x1 - x0 >= y1 - y0 ? 0 : 1, by = Float64Array.from(part, (i) => xy[2 * i + k]).sort(), mid = by[by.length >> 1];
    let low = 0;
    for (const i of part) { const s = xy[2 * i + k] < mid ? 1 : 2; side[i] = s; if (s === 1) low++; }
    if (!low || low === part.length) { for (const i of part) { order[--end] = i; side[i] = 0; } continue; }
    const a = [], b = [];
    for (const i of part) {
      if (side[i] === 2) { b.push(i); continue; }
      let between = false;
      for (let p = start[i]; p < start[i + 1]; p++) if (side[near[p]] === 2) { between = true; break; }
      if (between) order[--end] = i; else a.push(i);
    }
    for (const i of part) side[i] = 0;
    stack.push(Int32Array.from(a), Int32Array.from(b));
  }
  return order;
}

/** So many products of numbers are one step of the factor: a few ms. */
const STEP = 3e6;

/** The factor of a symmetric matrix, in steps (in-steps.js): by rows, each from the ones that reach it in the tree of what depends on what (Davis, "Direct Methods for Sparse Linear Systems", section 4). */
export function* factorOf(n, start, near, value, diag, xy) {
  const order = halved(n, start, near, xy), at = new Int32Array(n);
  yield;
  for (let k = 0; k < n; k++) at[order[k]] = k;
  // the part above the diagonal, by columns, in that order
  const Cp = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) { const v = order[k]; let c = 0; for (let p = start[v]; p < start[v + 1]; p++) if (at[near[p]] < k) c++; Cp[k + 1] = Cp[k] + c; }
  const Ci = new Int32Array(Cp[n]), Cx = new Float64Array(Cp[n]);
  for (let k = 0, q = 0; k < n; k++) { const v = order[k]; for (let p = start[v]; p < start[v + 1]; p++) { const i = at[near[p]]; if (i < k) { Ci[q] = i; Cx[q++] = value[p]; } } }
  const parent = new Int32Array(n).fill(-1), up = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) for (let p = Cp[k]; p < Cp[k + 1]; p++) for (let i = Ci[p]; i !== -1 && i < k;) { const next = up[i]; up[i] = k; if (next === -1) parent[i] = k; i = next; }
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
  for (let k = 0; k < n; k++) for (let t = reach(k); t < n; t++) count[stack[t]]++;
  const Lp = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) Lp[k + 1] = Lp[k] + count[k];
  const Li = new Int32Array(Lp[n]), Lx = new Float64Array(Lp[n]), D = new Float64Array(n), put = Lp.slice(0, n), x = new Float64Array(n);
  mark.fill(-1);
  yield;
  let done = 0;
  for (let k = 0; k < n; k++) {
    if (done > STEP) { done = 0; yield; }
    const top = reach(k);
    for (let p = Cp[k]; p < Cp[k + 1]; p++) x[Ci[p]] = Cx[p];
    let d = diag[order[k]];
    for (let t = top; t < n; t++) {
      const i = stack[t], xi = x[i], l = xi * D[i];
      x[i] = 0;
      done += put[i] - Lp[i];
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
    solve(b, out) {
      for (let k = 0; k < n; k++) { const v = 3 * order[k]; y[3 * k] = b[v]; y[3 * k + 1] = b[v + 1]; y[3 * k + 2] = b[v + 2]; }
      for (let k = 0; k < n; k++) { const a = y[3 * k], c = y[3 * k + 1], d = y[3 * k + 2]; for (let p = Lp[k]; p < Lp[k + 1]; p++) { const i = 3 * Li[p], l = Lx[p]; y[i] -= l * a; y[i + 1] -= l * c; y[i + 2] -= l * d; } }
      for (let k = n - 1; k >= 0; k--) { let a = y[3 * k] * D[k], c = y[3 * k + 1] * D[k], d = y[3 * k + 2] * D[k]; for (let p = Lp[k]; p < Lp[k + 1]; p++) { const i = 3 * Li[p], l = Lx[p]; a -= l * y[i]; c -= l * y[i + 1]; d -= l * y[i + 2]; } y[3 * k] = a; y[3 * k + 1] = c; y[3 * k + 2] = d; }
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

/** The turn that carries each triangle from where it stands closed to where it lies open, but for how it is stretched: R, nine numbers each; thin: those that have none to speak of. */
export function turnsOf(closed, open, tri) {
  const m = tri.length / 3, R = new Float64Array(9 * m), thin = new Uint8Array(m), p = new Float64Array(13), q = new Float64Array(13);
  for (let f = 0; f < m; f++) {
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

/** The turn R (row by row) as an axis times its angle: of all the angles that name it, the one nearest to the turn `near`. */
function turnVector(R, near, out) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), a = Math.acos(c);
  let x = R[7] - R[5], y = R[2] - R[6], z = R[3] - R[1], l = Math.hypot(x, y, z);
  if (l > 1e-7) { x /= l; y /= l; z /= l; } else if (c < 0) {
    const i = R[0] >= R[4] && R[0] >= R[8] ? 0 : R[4] >= R[8] ? 1 : 2;
    x = R[i] + (i === 0); y = R[3 + i] + (i === 1); z = R[6 + i] + (i === 2);
    l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
  } else { l = Math.hypot(near[0], near[1], near[2]); if (l > 1e-9) { x = near[0] / l; y = near[1] / l; z = near[2] / l; } else { x = y = 0; z = 1; } }
  const th = a + TAU * Math.round((near[0] * x + near[1] * y + near[2] * z - a) / TAU);
  out[0] = x * th; out[1] = y * th; out[2] = z * th;
  return out;
}

/** The vector v turned by the turn w (an axis times an angle): Rodrigues, with the vector as it is. */
function turned(w0, w1, w2, x, y, z, out) {
  const a2 = w0 * w0 + w1 * w1 + w2 * w2, a = Math.sqrt(a2), j = a < 1e-6 ? 1 : Math.sin(a) / a, h = a < 1e-6 ? 0.5 : (1 - Math.cos(a)) / a2, d = h * (w0 * x + w1 * y + w2 * z), c = 1 - h * a2;
  out[0] = x * c + j * (w1 * z - w2 * y) + w0 * d; out[1] = y * c + j * (w2 * x - w0 * z) + w1 * d; out[2] = z * c + j * (w0 * y - w1 * x) + w2 * d;
  return out;
}

export function createUnbend({ closed, open, tri, root = 0, keys = KEYS }) {
  const n = closed.length / 3, m = tri.length / 3;
  // from closed to open: each triangle's turn, as a matrix and as a vector
  const W = new Float64Array(3 * m), { R, thin } = turnsOf(closed, open, tri);
  // the turns, counted out from the root over the sheet
  const beside = new Int32Array(3 * m).fill(-1), edges = new Map();
  for (let f = 0; f < m; f++) for (let k = 0; k < 3; k++) {
    const a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3], key = a < b ? a * n + b : b * n + a, had = edges.get(key);
    if (had === undefined) edges.set(key, 3 * f + k); else { beside[3 * f + k] = Math.floor(had / 3); beside[had] = f; edges.delete(key); }
  }
  const queue = new Int32Array(m), seen = new Uint8Array(m), v = [0, 0, 0], r = [0, 0, 0];
  let most = 0, jump = 0, tail = 0;
  for (let first = root, h = 0; tail < m; first = seen.indexOf(0)) {
    if (first < 0) break;
    seen[first] = 1; queue[tail++] = first;
    if (!thin[first]) { turnVector(R.subarray(9 * first, 9 * first + 9), [0, 0, 0], v); W.set(v, 3 * first); }
    for (; h < tail; h++) {
      const f = queue[h];
      r[0] = W[3 * f]; r[1] = W[3 * f + 1]; r[2] = W[3 * f + 2];
      most = Math.max(most, Math.hypot(r[0], r[1], r[2]));
      for (let k = 0; k < 3; k++) {
        const g = beside[3 * f + k];
        if (g < 0 || seen[g]) continue;
        seen[g] = 1; queue[tail++] = g;
        if (thin[g]) { W.set(r, 3 * g); continue; }
        turnVector(R.subarray(9 * g, 9 * g + 9), r, v);
        W.set(v, 3 * g);
      }
    }
  }
  for (let f = 0; f < m; f++) for (let k = 0; k < 3; k++) { const g = beside[3 * f + k]; if (g > f && !thin[f] && !thin[g]) jump = Math.max(jump, Math.hypot(W[3 * f] - W[3 * g], W[3 * f + 1] - W[3 * g + 1], W[3 * f + 2] - W[3 * g + 2])); }

  // the two sides from the first corner of each triangle: as they are closed, and as they are open with the whole turn undone. So much of the one and so much of the
  // other, turned by a share of the turn, is where they are between; and a triangle that has no size on one of the two (a horn at its tip) needs no more than that
  const A = new Float64Array(6 * m), O = new Float64Array(6 * m), t = [0, 0, 0];
  for (let f = 0; f < m; f++) for (let k = 0; k < 2; k++) {
    const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1 + k], o = 6 * f + 3 * k;
    for (let y = 0; y < 3; y++) A[o + y] = closed[b + y] - closed[a + y];
    turned(-W[3 * f], -W[3 * f + 1], -W[3 * f + 2], open[b] - open[a], open[b + 1] - open[a + 1], open[b + 2] - open[a + 2], t);
    O.set(t, o);
  }
  // how much each side of a triangle counts: as its angle opposite says, at the shape it has half way
  const weight = new Float64Array(3 * m), count = new Int32Array(n + 1);
  for (let f = 0; f < m; f++) {
    const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let y = 0; y < 6; y++) P[3 + y] = (A[6 * f + y] + O[6 * f + y]) / 2;
    for (let k = 0; k < 3; k++) {
      const o = 3 * k, u = 3 * ((k + 1) % 3), w = 3 * ((k + 2) % 3), a = [0, 1, 2].map((y) => P[u + y] - P[o + y]), b = [0, 1, 2].map((y) => P[w + y] - P[o + y]);
      weight[3 * f + k] = (thin[f] ? 1e-2 : 1) * Math.max(1e-2, Math.min(25, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.max(1e-12, Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])))) / 2;
      count[tri[3 * f + (k + 1) % 3]]++; count[tri[3 * f + (k + 2) % 3]]++;
    }
  }
  // the matrix, a row a point: twice listed neighbours are added up
  const from = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) from[i + 1] = from[i] + count[i];
  const put = from.slice(0, n), list = new Int32Array(from[n]), values = new Float64Array(from[n]), diag = new Float64Array(n), last = new Int32Array(n).fill(-1);
  for (let f = 0; f < m; f++) for (let k = 0; k < 3; k++) {
    const i = tri[3 * f + (k + 1) % 3], j = tri[3 * f + (k + 2) % 3], w = weight[3 * f + k];
    list[put[i]] = j; values[put[i]++] = -w; list[put[j]] = i; values[put[j]++] = -w; diag[i] += w; diag[j] += w;
  }
  const start = new Int32Array(n + 1);
  let size = 0;
  for (let i = 0; i < n; i++) {
    const begins = size;
    for (let k = from[i]; k < from[i + 1]; k++) { const j = list[k]; if (last[j] >= begins) values[last[j]] += values[k]; else { last[j] = size; list[size] = j; values[size++] = values[k]; } }
    for (let k = begins; k < size; k++) last[list[k]] = -1;
    start[i + 1] = size;
  }
  // (held where the root is: the system says how the points lie to one another, and not where)
  const pin = tri[3 * root], hold = diag[pin];
  diag[pin] += hold;
  for (let i = 0; i < n; i++) if (!diag[i]) diag[i] = 1;                       // (a point of no triangle stays in the middle)
  let factor = null, factoring = null;
  const b = new Float64Array(3 * n), x = new Float64Array(3 * n), made = [];

  function solve(s, out) {
    b.fill(0);
    for (let f = 0; f < m; f++) {
      for (let k = 0; k < 2; k++) {
        const o = 6 * f + 3 * k;
        turned(s * W[3 * f], s * W[3 * f + 1], s * W[3 * f + 2], A[o] + s * (O[o] - A[o]), A[o + 1] + s * (O[o + 1] - A[o + 1]), A[o + 2] + s * (O[o + 2] - A[o + 2]), t);
        T[3 + 3 * k] = t[0]; T[4 + 3 * k] = t[1]; T[5 + 3 * k] = t[2];
      }
      for (let k = 0; k < 3; k++) {
        const u = (k + 1) % 3, w = (k + 2) % 3, i = 3 * tri[3 * f + u], l = 3 * tri[3 * f + w], g = weight[3 * f + k];
        for (let y = 0; y < 3; y++) { const e = g * (T[3 * u + y] - T[3 * w + y]); b[i + y] += e; b[l + y] -= e; }
      }
    }
    for (let y = 0; y < 3; y++) b[3 * pin + y] += hold * ((1 - s) * closed[3 * pin + y] + s * open[3 * pin + y]);
    factor.solve(b, x);
    for (let i = 0; i < 3 * n; i++) out[i] = x[i];
    return out;
  }
  const T = new Float64Array(9);

  /** The next piece of the work: a step of the factor, or one more place of the sheet. */
  function work() {
    if (!factor && !factoring) {
      const xy = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) { xy[2 * i] = open[3 * i]; xy[2 * i + 1] = open[3 * i + 1]; }
      factoring = factorOf(n, start, list, values, diag, xy);
    }
    if (!factor) {
      const { done, value } = factoring.next();
      if (done) { factor = value; factoring = null; }
      return true;
    }
    if (made.length === keys) return false;
    const k = made.length;
    // (its two ends are known)
    made.push(k === 0 ? Float32Array.from(closed) : k === keys - 1 ? Float32Array.from(open) : solve(k / (keys - 1), new Float32Array(3 * n)));
    return made.length < keys;
  }

  function at(s, out = new Float32Array(3 * n)) {
    while (made.length < keys) work();
    const u = Math.max(0, Math.min(1, s)) * (keys - 1), k = Math.min(keys - 2, Math.floor(u)), t = u - k;
    const B = made[k], D = made[k + 1];
    if (t === 0) { out.set(B); return out; }
    if (t === 1) { out.set(D); return out; }
    // a cubic through the two before and the two after; at an end the way goes on as it came
    const A = made[k - 1], E = made[k + 2], t2 = t * t, t3 = t2 * t;
    const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
    for (let i = 0; i < 3 * n; i++) {
      const p1 = B[i], p2 = D[i], d1 = A ? (p2 - A[i]) / 2 : E ? 2 * p2 - (3 * p1 + E[i]) / 2 : p2 - p1, d2 = E ? (E[i] - p1) / 2 : A ? (3 * p2 + A[i]) / 2 - 2 * p1 : p2 - p1;
      out[i] = h0 * p1 + h1 * d1 + h2 * p2 + h3 * d2;
    }
    return out;
  }
  return { at, work, n, m, most, jump, get ready() { return made.length === keys; }, get size() { return factor ? factor.size : 0; } };
}
