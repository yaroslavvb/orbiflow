// unfold-fit.js — points brought onto points, for the sheet and the figure it is laid on (unfold-figure.js): which goes to
// which, the turn that leaves the least, where a point is among the corners of a polygon. Pure numbers.

import { meanOf } from './vendor/folding/geom.js';

/** The most ways of matching a stand-in's marked points to the figure's that are tried for its turn. */
const WAYS_MOST = 60000;
/** How bad a fit of corners to corners may be (the share of the targets' spread it leaves) before the two are not matched. */
const FIT_WORST = 0.4;
export const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];

/** The turn, scale and shift of the plane that best take the points a onto the points b (least squares, no mirror). */
export function fit2(a, b) {
  const n = a.length;
  let ax = 0, ay = 0, bx = 0, by = 0;
  for (let i = 0; i < n; i++) { ax += a[i][0]; ay += a[i][1]; bx += b[i][0]; by += b[i][1]; }
  ax /= n; ay /= n; bx /= n; by /= n;
  let re = 0, im = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    const px = a[i][0] - ax, py = a[i][1] - ay, qx = b[i][0] - bx, qy = b[i][1] - by;
    re += px * qx + py * qy; im += px * qy - py * qx; aa += px * px + py * py; bb += qx * qx + qy * qy;
  }
  if (!(aa > 0) || !(bb > 0)) return null;
  return { s: Math.hypot(re, im) / aa, turn: Math.atan2(im, re), ca: [ax, ay], cb: [bx, by], err: Math.max(0, 1 - (re * re + im * im) / (aa * bb)) };
}
/**
 * Like onto like (the same order), each once: the matching whose fit is best, and of equal fits the least turned. Of more
 * than six points, only the ways that keep their order round the middle, which is all that a sheet can do: one for each
 * step round. (A seventh cone point or corner used to have no matching, and the surface a fade of two shapes.)
 * worst: how bad the fit may be.
 */
export function bestMatch(src, dst, worst = FIT_WORST) {
  const n = src.length;
  if (n !== dst.length || n < 3) return null;
  let best = null;
  const perm = new Array(n), used = new Array(n).fill(false);
  const judge = () => {
    const f = fit2(src.map((s) => s.xy), perm.map((j) => dst[j].xy));
    if (f && (!best || f.err < best.fit.err - 1e-9 || (Math.abs(f.err - best.fit.err) <= 1e-9 && Math.abs(f.turn) < Math.abs(best.fit.turn) - 1e-9))) best = { perm: perm.slice(), fit: f };
  };
  const walk = (k) => {
    if (k === n) { judge(); return; }
    for (let j = 0; j < n; j++) if (!used[j] && dst[j].order === src[k].order) { used[j] = true; perm[k] = j; walk(k + 1); used[j] = false; }
  };
  if (n <= 6) walk(0);
  else {
    const round = (list) => { const c = [0, 1].map((d) => list.reduce((s, x) => s + x.xy[d], 0) / n); return list.map((x, i) => ({ i, a: Math.atan2(x.xy[1] - c[1], x.xy[0] - c[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i); };
    const si = round(src), di = round(dst);
    for (let step = 0; step < n; step++) if (si.every((i, k) => src[i].order === dst[di[(k + step) % n]].order)) { si.forEach((i, k) => { perm[i] = di[(k + step) % n]; }); judge(); }
  }
  return best && best.fit.err <= worst ? best : null;
}
/** The unit quaternion [x, y, z, w] of the rotation whose columns are a, b, c (a right-handed orthonormal frame). */
export function quatOfFrame(a, b, c) {
  const m00 = a[0], m10 = a[1], m20 = a[2], m01 = b[0], m11 = b[1], m21 = b[2], m02 = c[0], m12 = c[1], m22 = c[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/**
 * A polygon by its corners (in the order given, about their mean, which must lie inside): for a point, the sector
 * it is in (between corner k and the next) and its weights there: point = mean + al (P_k - mean) + be (P_k+1 - mean).
 * al + be is 1 on the rim.
 */
export function sectorsOf(pts) {
  const n = pts.length, c = meanOf(pts);
  const rel = pts.map((p) => [p[0] - c[0], p[1] - c[1]]);
  // (corners in counter-clockwise order about the mean)
  const order = rel.map((p, i) => ({ i, a: Math.atan2(p[1], p[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
  const det = order.map((i, k) => cross2(rel[i], rel[order[(k + 1) % n]]));
  return {
    c, order, n, convex: det.every((d) => d > 1e-12),
    at(x, y, out) {
      const d = [x - c[0], y - c[1]];
      let bk = 0, bal = 0, bbe = 0, bm = -Infinity;
      for (let k = 0; k < n; k++) {
        const P = rel[order[k]], Q = rel[order[(k + 1) % n]];
        const al = cross2(d, Q) / det[k], be = cross2(P, d) / det[k], m = Math.min(al, be);
        if (m > bm) { bm = m; bk = k; bal = al; bbe = be; }
      }
      out.k = bk; out.al = Math.max(0, bal); out.be = Math.max(0, bbe);
      return out;
    },
  };
}

/**
 * How far a plate's rim is from its middle along the direction theta: contour, the rim's points { u, v } in order,
 * closed, about the middle (figure.js). The nearest crossing; 1 where there is none.
 */
export function rimAlong(contour, theta) {
  const ux = Math.cos(theta), uy = Math.sin(theta), side = (p) => ux * p.v - uy * p.u;
  /** How far out the direction crosses the piece from p0 to p1; Infinity where it does not. */
  const crossing = (p0, p1) => {
    const sx = p1.u - p0.u, sy = p1.v - p0.v, det = sx * uy - sy * ux;
    if (Math.abs(det) < 1e-12) return Infinity;
    // (the middle + t (ux, uy) = p0 + k (sx, sy))
    const t = (sx * p0.v - sy * p0.u) / det, k = side(p0) / det;
    return k < -1e-9 || k > 1 + 1e-9 || !(t > 1e-9) ? Infinity : t;
  };
  let best = Infinity, from = contour[contour.length - 1], was = from ? side(from) : 0;
  for (const p of contour) {
    // (a piece with both its ends well on one side of the direction's line is not crossed. Nearly all are, and every point of a sheet asks.)
    const now = side(p);
    if (!(was > 1e-6 && now > 1e-6) && !(was < -1e-6 && now < -1e-6)) best = Math.min(best, crossing(from, p));
    from = p; was = now;
  }
  return Number.isFinite(best) ? best : 1;
}

/**
 * The turn about `c` that brings one set of points nearest to another, the sum of the squares of what is left the least
 * (Horn's: the largest eigenvector of a 4 by 4 matrix, here by its powers). As a quaternion [x, y, z, w].
 */
export function fittedTurn(from, to, c) {
  const S = new Float64Array(9);
  for (let k = 0; k < from.length; k += 3) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[3 * i + j] += (from[k + i] - c[i]) * (to[k + j] - c[j]);
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const shift = N.reduce((s, r) => s + r.reduce((t, x) => t + Math.abs(x), 0), 0) / 4;
  let v = [1, 0.1, 0.2, 0.3];
  for (let i = 0; i < 600; i++) { const u = N.map((r, a) => r.reduce((t, x, b) => t + x * v[b], shift * v[a])), l = Math.hypot(...u) || 1; v = u.map((x) => x / l); }
  return v[0] < 0 ? [-v[1], -v[2], -v[3], -v[0]] : [v[1], v[2], v[3], v[0]];
}

/** The sheet's points given to the figure's marks, like to like (src: [{ c, a: where it stands, want: the kind }]), by the least that a turn leaves: { got: how many have one, err, turn, pick: each point's mark, or -1 }. */
export function likeOntoLike(src, marks) {
  let best = null;
  const pick = new Array(src.length).fill(-1), used = new Array(marks.length).fill(false);
  /** One way of giving the points to the marks (pick), weighed: the turn it asks, and what the turn leaves. */
  const judge = () => {
    let S = 0, C = 0, aa = 0, bb = 0, got = 0;
    for (let i = 0; i < src.length; i++) {
      if (pick[i] < 0) continue;
      const a = src[i].a, b = marks[pick[i]].xy;
      S += cross2(a, b); C += a[0] * b[0] + a[1] * b[1]; aa += a[0] * a[0] + a[1] * a[1]; bb += b[0] * b[0] + b[1] * b[1]; got++;
    }
    // (what a turn can do nothing about counts for no turn: two points one over the other, a point in the middle)
    const lever = Math.hypot(S, C), turn = lever > 1e-6 * (aa + bb) + 1e-12 ? Math.atan2(S, C) : 0, err = aa + bb - 2 * lever;
    if (!best || got > best.got || (got === best.got && (err < best.err - 1e-9 || (Math.abs(err - best.err) <= 1e-9 && Math.abs(turn) < Math.abs(best.turn) - 1e-9)))) best = { got, err, turn, pick: pick.slice() };
  };
  const walk = (k) => {
    if (k === src.length) { judge(); return; }
    let any = false;
    for (let j = 0; j < marks.length; j++) {
      if (used[j] || marks[j].kind !== src[k].want || marks[j].order !== src[k].c.order) continue;
      any = true; used[j] = true; pick[k] = j; walk(k + 1); used[j] = false; pick[k] = -1;
    }
    if (!any) walk(k + 1);
  };
  // (every way of giving the points to the marks is tried: for a dozen points of one kind that is hundreds of
  // millions of ways. Past WAYS_MOST only the ways that keep the order round the middle are tried, one for each
  // step round: the points and the marks, each in the order they stand in, like onto like.)
  let ways = 1;
  const free = new Map();
  for (const sr of src) {
    const key = sr.want + ':' + sr.c.order, m = free.has(key) ? free.get(key) : marks.filter((x) => x.kind === sr.want && x.order === sr.c.order).length;
    ways *= Math.max(1, m); free.set(key, m - 1);
  }
  if (ways <= WAYS_MOST) walk(0);
  else if (src.length === marks.length) {
    const n = src.length, round = (list, at) => list.map((x, i) => ({ i, a: Math.atan2(at(x)[1], at(x)[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
    const si = round(src, (x) => x.a), mi = round(marks, (x) => x.xy);
    for (let step = 0; step < n; step++) {
      let like = true;
      for (let i = 0; i < n && like; i++) { const sr = src[si[i]], mk = marks[mi[(i + step) % n]]; like = mk.kind === sr.want && mk.order === sr.c.order; pick[si[i]] = mi[(i + step) % n]; }
      if (like) judge();
    }
  }
  return best;
}
