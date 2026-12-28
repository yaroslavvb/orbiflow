// draw-geom.js — straight lines on the three surfaces, and how a line is folded back into the surface's own piece.
//
// The Draw print (draw-model.js) keeps everything he draws as points of the surface's own piece: a stroke that runs
// across a wall is cut there, and each part is kept where a symmetry of the surface puts it in the piece, with that
// symmetry beside it. Every copy of the piece then shows every part, and the picture has the surface's symmetry
// whatever was drawn, and wherever. A ball shot from a cannon goes the same way: its straight line through the
// plane is a path in the piece that turns back at every mirror and comes in again across every other wall.
//
// Points are the model's own: on the hyperbolic plane [x, y, z] with x² + y² − z² = −1, on the sphere a unit
// vector, on the flat plane [x, y, 1]. A heading is a unit vector along the surface at its point (on the flat plane
// [dx, dy, 0]). A symmetry is a 3×3 matrix, and carries points and headings alike.
// Pure: no DOM, no WebGL.

import { mdot as mink, tidyHigh } from './hyp.js';
import { I3, dot3, cross3, apply3, mul3, invIso } from './tc-group.js';
import { combine3 } from './gl-math.js';

export { mink, dot3 };

/** The point x put back on its surface (the last coordinate worked out anew, or the length made 1). */
export function fixPoint(kind, x) {
  if (kind === 'H') return [x[0], x[1], Math.sqrt(1 + x[0] * x[0] + x[1] * x[1])];
  if (kind === 'S') { const l = Math.sqrt(dot3(x, x)) || 1; return [x[0] / l, x[1] / l, x[2] / l]; }
  return [x[0], x[1], 1];
}

/**
 * Whether p is a point of its surface that the numbers carry: every part a number, on the surface, and no farther
 * off than a drawing goes. What the browser's store gives back is asked this point by point: a stored point at
 * 10²⁰⁰ has no height on the hyperbolic plane (the square overflows), and whatever was worked out from it was no
 * number, without a word.
 *   hyperbolic: the height, which is the cosh of how far the point is from the middle, at most FAR_H_COSH (28
 *   units out: a copy there is a millionth of a millionth of the one in the middle); flat: FAR_E either way.
 */
export const FAR_H_COSH = 1e12, FAR_E = 1e9;
export function carried(kind, p) {
  if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) return false;
  if (kind === 'H') return p[2] <= FAR_H_COSH;
  if (kind === 'S') return Math.abs(dot3(p, p) - 1) < 1e-6;
  return Math.abs(p[0]) <= FAR_E && Math.abs(p[1]) <= FAR_E;
}

/** The vector v as a heading at the point p: its part along the surface, of length 1 (null where it has none). */
export function fixDir(kind, p, v) {
  let d;
  if (kind === 'E') d = [v[0], v[1], 0];
  else {
    // (on the hyperboloid <p, p> = −1 and the part along p is −<v, p> p; on the sphere <p, p> = 1 and it is <v, p> p)
    const k = kind === 'H' ? mink(v, p) : -dot3(v, p);
    d = [v[0] + k * p[0], v[1] + k * p[1], v[2] + k * p[2]];
  }
  const n2 = kind === 'H' ? mink(d, d) : dot3(d, d);
  if (!(n2 > 1e-24 && n2 < Infinity)) return null;         // (none, or one too long to measure: a stored 10²⁰⁰)
  const l = Math.sqrt(n2);
  return [d[0] / l, d[1] / l, d[2] / l];
}

/**
 * How far the point a is from the point b. From the difference of the two, not from their product: the product of
 * two near points is 1 but for a part in 10¹⁶ of the coordinates' squares, and its arc cosine then is right to a
 * part in 10⁸ at best, to a part in 10⁶ five units out on the hyperbolic plane. Solve drives a ball's end onto a
 * copy of its cannon by this length, and until Sun 13 Dec 2026 its steps stopped a millionth short of it.
 */
export function dist(kind, a, b) {
  if (kind === 'H') {
    // 4 sinh²(d/2) = <a − b, a − b>; the heights' difference comes from the other two (z² = 1 + x² + y²)
    const dx = a[0] - b[0], dy = a[1] - b[1], dz = (dx * (a[0] + b[0]) + dy * (a[1] + b[1])) / (a[2] + b[2]);
    return 2 * Math.asinh(0.5 * Math.sqrt(Math.max(0, dx * dx + dy * dy - dz * dz)));
  }
  if (kind === 'S') {
    // (the sine from the cross product, the cosine from the dot: right at every angle, near none and near a half turn)
    const cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0];
    return Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), dot3(a, b));
  }
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The point the length s along the straight line from p with the heading d. */
export function step(kind, p, d, s) {
  if (kind === 'E') return [p[0] + s * d[0], p[1] + s * d[1], 1];
  const c = kind === 'H' ? Math.cosh(s) : Math.cos(s), sn = kind === 'H' ? Math.sinh(s) : Math.sin(s);
  return combine3(c, p, sn, d);
}

/** The heading there: d carried along its own line by the length s. */
export function heading(kind, p, d, s) {
  if (kind === 'E') return [d[0], d[1], 0];
  const c = kind === 'H' ? Math.cosh(s) : Math.cos(s), sn = kind === 'H' ? Math.sinh(s) : Math.sin(s), k = kind === 'H' ? 1 : -1;
  return combine3(k * sn, p, c, d);
}

/** From p towards q: { d (the heading at p), s (how far) }; d is null where q is p itself (or, on the sphere, opposite). */
export function toward(kind, p, q) {
  const s = dist(kind, p, q);
  if (!(s > 1e-13)) return { d: null, s: 0 };
  if (kind === 'E') return { d: [(q[0] - p[0]) / s, (q[1] - p[1]) / s, 0], s };
  return { d: fixDir(kind, p, q), s };
}

/** The heading a quarter turn to the left of d at p (anticlockwise, as the model's own x and y turn). */
export function left(kind, p, d) {
  if (kind === 'E') return [-d[1], d[0], 0];
  // (the cross product of the surface's own space: on the hyperboloid the last coordinate's sign is turned)
  const n = cross3(p, d);
  if (kind === 'H') n[2] = -n[2];
  return fixDir(kind, p, n) || n;
}

/** The heading at p that stands at the angle a (radians, anticlockwise) from the heading d. */
export function turned(kind, p, d, a) {
  const n = left(kind, p, d), c = Math.cos(a), s = Math.sin(a);
  return combine3(c, d, s, n);
}

/** The angle from the heading d to the vector v at p (v need not lie along the surface exactly). */
export function angleTo(kind, p, d, v) {
  const n = left(kind, p, d), ip = kind === 'H' ? mink : dot3;
  return Math.atan2(ip(v, n), ip(v, d));
}

/** Some heading at p, the same one every time: the model's own x direction as it lies along the surface there. */
export function someDir(kind, p) {
  return fixDir(kind, p, [1, 0, 0]) || fixDir(kind, p, [0, 1, 0]) || [1, 0, 0];
}

/**
 * How far along the line from x with the heading d the wall between p0 and its copy w is crossed outwards: the
 * length, or Infinity where the line does not leave by this wall. (A point on the wall, heading in, does not.)
 */
export function wallAhead(kind, p0, w, x, d) {
  if (kind === 'E') {
    const nx = w[0] - p0[0], ny = w[1] - p0[1];
    const A = 2 * (x[0] * nx + x[1] * ny) - (w[0] * w[0] + w[1] * w[1] - p0[0] * p0[0] - p0[1] * p0[1]), B = 2 * (d[0] * nx + d[1] * ny);
    return B > 1e-14 ? Math.max(0, -A / B) : Infinity;
  }
  const n = [w[0] - p0[0], w[1] - p0[1], w[2] - p0[2]];
  if (kind === 'H') {
    const A = mink(x, n), B = mink(d, n);
    if (!(B > 1e-14) || !(Math.abs(A) < B)) return Infinity;
    return Math.max(0, Math.atanh(-A / B));
  }
  const A = dot3(x, n), B = dot3(d, n);
  if (Math.abs(A) < 1e-15 && Math.abs(B) < 1e-15) return Infinity;
  if (A > 0 && B > 0) return 0;                             // (a hair beyond the wall already, and going on outwards)
  // Where the great circle next leaves by this wall. A wall a hair ahead is crossed at once, however near: a way
  // through a corner of the piece meets two walls at one point, and the closed ways of a sphere with mirrors go
  // through its corners. (Until Sun 13 Dec 2026 a crossing nearer than 10⁻¹¹ was put off by a whole turn, the way
  // went on outside the piece, and such a way, solved and closed, read as open the next time it was folded.)
  let s = Math.atan2(-A, B);
  if (s < 0) s += 2 * Math.PI;
  return s;
}

/** Whether the point x of the model lies in the surface's own piece (round p0, between the walls), to a tolerance. */
export function inPiece(set, x, tol = 1e-9) {
  const kind = set.kind, p0 = set.p0;
  const d0 = kind === 'H' ? -mink(x, p0) : kind === 'S' ? -dot3(x, p0) : (x[0] - p0[0]) * (x[0] - p0[0]) + (x[1] - p0[1]) * (x[1] - p0[1]);
  for (const wl of set.walls) {
    const w = wl.w;
    const dw = kind === 'H' ? -mink(x, w) : kind === 'S' ? -dot3(x, w) : (x[0] - w[0]) * (x[0] - w[0]) + (x[1] - w[1]) * (x[1] - w[1]);
    if (dw < d0 - tol) return false;
  }
  return true;
}

/** How much of a way is left unfolded, at most, where it goes through more walls than are folded (hyperbolic). */
export const FLIGHT_REST_H = 24;

/**
 * The way of a straight line through the surface's own piece: from the point x of the piece, with the heading d,
 * for the length L. `set`: the piece as the Clocks have it (clocks.js, buildClocks: kind, p0, walls [{ g, gInv, w,
 * vi }], N, mul). Gives the legs, [{ s0, s1, x, d, h, hv }]: from the length s0 to s1 the line runs in the piece
 * from x with the heading d, and h (of the value hv) is the symmetry that carries that leg to where the line itself
 * runs, as seen from where it began (the first leg's is the identity).
 * `h0`, `hv0`: the symmetry and the value to begin with (a stroke that goes on from a part already folded).
 */
export function flight(set, x, d, L, { most = 800, h0 = I3, hv0 = 0 } = {}) {
  const kind = set.kind, p0 = set.p0, walls = set.walls, N = set.N || 1, mulT = set.mul;
  const legs = [];
  let h = h0, hv = hv0, s0 = 0;
  x = fixPoint(kind, x); d = fixDir(kind, x, d) || someDir(kind, x);
  for (let n = 0; n < most; n++) {
    let best = null, at = Infinity;
    for (const wl of walls) {
      const s = wallAhead(kind, p0, wl.w, x, d);
      if (s < at) { at = s; best = wl; }
    }
    if (!best || !(s0 + at < L)) { legs.push({ s0, s1: L, x, d, h, hv }); return legs; }
    legs.push({ s0, s1: s0 + at, x, d, h, hv });
    const xe = step(kind, x, d, at), de = heading(kind, x, d, at);
    x = fixPoint(kind, apply3(best.gInv, xe));
    d = fixDir(kind, x, apply3(best.gInv, de)) || someDir(kind, x);
    h = mul3(h, best.g);
    hv = mulT ? mulT[hv * N + best.vi] : 0;
    s0 += at;
  }
  // (more walls than `most`: the rest is left unfolded. On the hyperbolic plane no more of it than the numbers
  // carry: a rest hundreds long, of a cannon stored with every count at its most, was stepped with a cosh that
  // overflowed, and its balls came out as no numbers at all)
  legs.push({ s0, s1: kind === 'H' ? Math.min(L, s0 + FLIGHT_REST_H) : L, x, d, h, hv });
  legs.cut = true;
  return legs;
}

/** Where a way stands at the length s: { x, d, leg } (the point and the heading in the piece, and which leg). */
export function alongFlight(kind, legs, s) {
  let lo = 0, hi = legs.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (legs[mid].s1 <= s) lo = mid + 1; else hi = mid; }
  const leg = legs[lo], t = Math.max(0, Math.min(leg.s1 - leg.s0, s - leg.s0));
  return { x: step(kind, leg.x, leg.d, t), d: heading(kind, leg.x, leg.d, t), leg: lo };
}

/**
 * The legs of a way added to the parts of a folded line: the first goes on with the last part, each later one begins
 * a part of its own. Gives the point the way ends in.
 */
function addLegs(kind, legs, parts) {
  let cur = parts[parts.length - 1], q = null;
  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k], end = step(kind, leg.x, leg.d, leg.s1 - leg.s0);
    if (k > 0) { cur = { h: leg.h, hv: leg.hv, pts: [leg.x[0], leg.x[1], leg.x[2]] }; parts.push(cur); }
    cur.pts.push(end[0], end[1], end[2]);
    q = fixPoint(kind, end);
  }
  return q;
}

/**
 * A line of points anywhere on the surface (the piece's frame), folded into the piece: the parts,
 * [{ h, hv, pts: [x, y, z, x, y, z, …] }], each a run of points of the piece with the symmetry h (of the value hv)
 * that carries it to where it was drawn. Where the line crosses a wall the crossing itself ends one part and, as
 * the other wall's point, begins the next. `locate(x)`: which copy a point lies in, { g, f, vi } (tc-kernel.js,
 * tcLocate, on the set's own `tc`).
 */
export function foldLine(set, locate, pts) {
  const kind = set.kind, n = Math.floor(pts.length / 3), parts = [];
  if (!n) return parts;
  const first = fixPoint(kind, [pts[0], pts[1], pts[2]]), loc = locate(first);
  let h = loc.g, hi = loc.f, hv = loc.vi, q = fixPoint(kind, apply3(hi, first));
  parts.push({ h, hv, pts: [q[0], q[1], q[2]] });
  for (let i = 1; i < n; i++) {
    const P = fixPoint(kind, [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]]);
    const t = fixPoint(kind, apply3(hi, P));
    if (inPiece(set, t, 0)) { parts[parts.length - 1].pts.push(t[0], t[1], t[2]); q = t; continue; }
    const to = toward(kind, q, t);
    if (!to.d) continue;
    const legs = flight(set, q, to.d, to.s, { most: 64, h0: h, hv0: hv });
    q = addLegs(kind, legs, parts);
    const lastLeg = legs[legs.length - 1];
    if (lastLeg.h !== h) { h = lastLeg.h; hv = lastLeg.hv; hi = invIso(kind, h); }
  }
  return parts;
}

/** The length of a run of points [x, y, z, …]. */
export function runLength(kind, pts) {
  let L = 0;
  for (let i = 3; i + 2 < pts.length; i += 3) L += dist(kind, [pts[i - 3], pts[i - 2], pts[i - 1]], [pts[i], pts[i + 1], pts[i + 2]]);
  return L;
}

/** How far the point x is from the stretch between a and b (points of one surface, the stretch short). */
export function distToStretch(kind, x, a, b) {
  const ab = toward(kind, a, b);
  if (!ab.d) return dist(kind, x, a);
  const ax = toward(kind, a, x);
  if (!ax.d) return 0;
  const ip = kind === 'H' ? mink : dot3;
  const along = ax.s * (kind === 'E' ? ax.d[0] * ab.d[0] + ax.d[1] * ab.d[1] : ip(ax.d, ab.d));
  if (along <= 0) return ax.s;
  if (along >= ab.s) return dist(kind, x, b);
  return dist(kind, x, step(kind, a, ab.d, along));
}

/**
 * A stroke as it is drawn, folded point by point: `beginLine` stands its first point in the piece, and `extendLine`
 * takes the next one. The line keeps both what is shown while the hand moves (`parts`, folded, as foldLine would
 * give them) and what the drawing keeps (`raw`: the same points not folded, in the piece's frame).
 *
 * Which copy of the next point is meant? The hand went straight from the last point to this one, so it is the copy
 * the stroke's own unfolding has it at: `line.A` carries a point of the picture into the frame the stroke began in.
 * That copy is taken when the way to it is as long as the hand's (`expect`, a length of the surface: the hand's way
 * on the screen by the chart's size there). It is not when the picture has been stood on another copy between the
 * two points, which the page does to a hyperbolic picture now and then: the way is then longer than the hand's by a
 * whole copy, and the point is taken as the copy of it that lies nearest the last one, in the piece or next door,
 * and the stroke's unfolding goes on from there. With no `expect` the nearest copy is always taken.
 */
export function beginLine(set, locate, P) {
  const kind = set.kind, P0 = fixPoint(kind, P), loc = locate(P0), q = fixPoint(kind, apply3(loc.f, P0));
  const first = { h: Array.from(loc.g), hv: loc.vi, pts: [q[0], q[1], q[2]] };
  return { set, locate, q, h: first.h, hv: loc.vi, parts: [first], len: 0, A: I3.slice(), raw: [P0[0], P0[1], P0[2]] };
}
export function extendLine(line, P, expect = null) {
  const set = line.set, kind = set.kind, hInv = invIso(kind, line.h);
  let t = null, best = Infinity;
  if (expect !== null) {
    const y = fixPoint(kind, apply3(mul3(hInv, line.A), P)), d = dist(kind, line.q, y);
    if (d <= 3 * expect + 1e-9) { t = y; best = d; }
  }
  if (!t) {
    const loc = line.locate(fixPoint(kind, P)), q = fixPoint(kind, apply3(loc.f, P));
    let via = null;
    t = q; best = dist(kind, line.q, q);
    for (const wl of set.walls) { const y = fixPoint(kind, apply3(wl.g, q)), d = dist(kind, line.q, y); if (d < best - 1e-12) { best = d; t = y; via = wl.g; } }
    // (the stroke's unfolding from here on: the picture's point goes to this copy of it)
    line.A = mul3(line.h, via ? mul3(via, loc.f) : loc.f);
  }
  if (!(best > 1e-12)) return false;
  const to = toward(kind, line.q, t);
  if (!to.d) return false;
  // (the point not folded: by the way it is taken, and not by the symmetry that the parts have come to, a product of as many as the line has gone through walls)
  const U = fixPoint(kind, apply3(line.A, P));
  line.raw.push(U[0], U[1], U[2]);
  const legs = flight(set, line.q, to.d, to.s, { most: 64, h0: line.h, hv0: line.hv });
  line.q = addLegs(kind, legs, line.parts);
  const last = legs[legs.length - 1];
  // (that product is put right at every step. Far out in a radial view a hand's stroke goes hundreds of units round the middle, and on oooooo, whose symmetries are true to ten places, the ink had left the pointer by 14 px)
  line.h = kind === 'H' ? tidyHigh(last.h) : last.h; line.hv = last.hv; line.len += best;
  return true;
}

/** The point half-way between two points of a surface (not opposite ones of a sphere). */
export function midPoint(kind, a, b) {
  if (kind === 'E') return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1];
  const m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const n2 = kind === 'H' ? -mink(m, m) : dot3(m, m);
  if (!(n2 > 1e-24)) return a.slice();
  const l = Math.sqrt(n2);
  return [m[0] / l, m[1] / l, m[2] / l];
}

/**
 * The symmetry of the whole surface that slides it along the straight line from p to q and takes p to q: a shift of
 * the flat plane, a turn of the sphere about the pole of that line, the hyperbolic plane's slide along it. What a
 * hand that holds a point of the surface does to all of it. The identity where q is p (or, on the sphere, opposite).
 */
export function slide(kind, p, q) {
  if (kind === 'E') return [1, 0, q[0] - p[0], 0, 1, q[1] - p[1], 0, 0, 1];
  const w = toward(kind, p, q);
  if (!w.d) return I3.slice();
  const d = w.d, n = left(kind, p, d), p1 = step(kind, p, d, w.s), d1 = heading(kind, p, d, w.s);
  // (p, d, n is a frame of the surface's own space, and so is p1, d1, n: the slide carries the one to the other. A
  // vector's part along each is its product with it, by the surface's own product: on the hyperboloid the last
  // coordinate counts with a minus, and a point's product with itself is −1)
  const h = kind === 'H', sp = h ? [-p[0], -p[1], p[2]] : p, sd = h ? [d[0], d[1], -d[2]] : d, sn = h ? [n[0], n[1], -n[2]] : n;
  const M = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[3 * i + j] = p1[i] * sp[j] + d1[i] * sd[j] + n[i] * sn[j];
  return M;
}
