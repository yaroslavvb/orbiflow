// kaleido.js — a hyperbolic kaleidoscope: a polygon T whose corners have the angles π/m, the group W its mirrors
// generate, and the cells w(T). Pure: no DOM.
//
//   trianglePolygon(a, b, c)        T with the angles π/a, π/b, π/c at its vertices 0, 1, 2
//   lambertPolygon(m)               the quadrilateral with right angles at its vertices 0, 1, 3 and π/m at vertex 2,
//                                   the one with a mirror symmetry (its two sides at vertex 0 are equally long)
//   tangentialPolygon(orders)       the polygon with the angles π/orders[i] in that order whose sides all touch one
//                                   circle (three corners or more: with four or more the angles leave the shape free,
//                                   and this is the roundest of them)
//   makeKaleidoscope(poly, opts)    -> K: T moved so that a chosen point of it is the origin, with its mirrors
//   K.fold(p)                       the point of T in the orbit of p, and the cell p lies in
//   K.cellsNear(centre, radius)     the cells whose middle is within `radius` of `centre`
//   K.cellsOver(seed, poly)         the cells that meet a convex polygon of the Klein disc, walked from the cell of `seed`
//
// A corner may lie at infinity (its order is Infinity, its angle 0: two sides that meet on the rim). Such a polygon
// is not compact, and its kaleidoscope says so: K.cusped, K.ideal[i], and K.xi[i] = [x, y, 1], the rim's point. No
// point of the plane is that corner, so K.verts[i] is a point that STANDS FOR it: TIP_DEPTH along the ray from the
// kaleidoscope's middle to the corner, inside T, a hair from both sides. Nothing that is drawn can tell it from the
// corner (it is less than a thousandth of the disc's radius from the rim), and everything that is measured goes by
// the sides themselves, which are exact.
//
// A polygon is { normals, orders }: side i runs from vertex i to vertex i + 1, normals[i] is the unit normal of its
// geodesic pointing INTO T, and orders[i] = m at vertex i (the corner between side i − 1 and side i) for the angle π/m.
//
// A side may be OPEN (poly.open[i]): no mirror stands in it. It is the waist of a funnel: beyond it the surface runs
// on, and the group has no reflection there. The cells are then the images of T under the mirrors of its other
// sides alone, they fill only a part of the plane (the convex core's cover), and a point beyond an open side of a
// cell belongs to that cell: K.open, and fold(p) stops there.
// A cell is { M, flip, word }: M the element of W with cell = M(T) (h2.js matrix), flip 1 when M reverses orientation,
// word the list of sides whose reflections, multiplied in order, give M.

import { form, onSheet, unit, mul, apply, inv, det, reflection, rotation, boost, meet, ident, dist, toKlein } from './h2.js';

const PI = Math.PI;

export function trianglePolygon(a, b, c) {
  const al = PI / a, be = PI / b, ga = PI / c;
  if (!(al + be + ga < PI - 1e-9)) throw new Error(`the triangle ${a} ${b} ${c} is not hyperbolic`);
  // vertex 0 at the origin, side 0 along +x, side 2 along the ray at the angle al
  const n0 = [0, 1, 0], n2 = [Math.sin(al), -Math.cos(al), 0];
  const y = -Math.cos(be), x = -(Math.cos(ga) + Math.cos(al) * Math.cos(be)) / Math.sin(al);
  const n1 = [x, y, -Math.sqrt(x * x + y * y - 1)];
  return { normals: [n0, n1, n2], orders: [a, b, c] };
}

export function lambertPolygon(m) {
  // right angles at 0, 1, 3; at vertex 2 the angle phi with cos phi = sinh a · sinh b; the symmetric one: a = b
  const s = Math.sqrt(Math.cos(PI / m)), ch = Math.sqrt(1 + s * s);
  return { normals: [[0, 1, 0], [-ch, 0, -s], [0, -ch, -s], [1, 0, 0]], orders: [2, 2, m, 2] };
}

/**
 * The polygon with the angles π/orders[i] at its vertices 0, 1, … in order, whose sides all touch one circle about the
 * origin. There is exactly one such polygon for angles that a hyperbolic polygon can have.
 *
 * A corner of the angle 2a whose two sides touch the circle of radius r sees its two points of touch from the middle
 * under the angle 2 phi, sin phi = cos a / cosh r (the right triangle of the middle, the corner and a point of touch).
 * Round the circle the angles 2 phi make a full turn: that fixes r. Side i touches the circle in the direction psi_i,
 * and psi_i = psi_(i−1) + 2 phi_i; vertex 0 lies along +x.
 */
export function tangentialPolygon(orders) {
  const k = orders.length;
  if (k < 3) throw new Error('a polygon has three corners at least');
  // (a corner at infinity: the order Infinity, the angle 0)
  for (const m of orders) if (!(m === Infinity || (Number.isFinite(m) && m >= 2))) throw new Error(`a corner of the order ${m}: not a kaleidoscope's`);
  const half = orders.map((m) => (m === Infinity ? 0 : PI / (2 * m)));
  const turn = (r) => { const ch = Math.cosh(r); let s = 0; for (const a of half) s += Math.asin(Math.min(1, Math.cos(a) / ch)); return s; };
  if (!(turn(0) > PI + 1e-9)) throw new Error(`the polygon ${orders.join(' ')} is not hyperbolic`);
  let lo = 0, hi = 1;
  while (turn(hi) > PI) hi *= 2;
  for (let it = 0; it < 90; it++) { const mid = (lo + hi) / 2; if (turn(mid) > PI) lo = mid; else hi = mid; }
  const r = (lo + hi) / 2, ch = Math.cosh(r), sh = Math.sinh(r);
  const normals = [];
  let psi = Math.asin(Math.min(1, Math.cos(half[0]) / ch));
  for (let i = 0; i < k; i++) {
    if (i > 0) psi += 2 * Math.asin(Math.min(1, Math.cos(half[i]) / ch));
    normals.push([-ch * Math.cos(psi), -ch * Math.sin(psi), -sh]);
  }
  return { normals, orders: orders.slice(), inradius: r };
}

/** The vertices of a polygon given by its sides' inward normals: vertex i is where side i − 1 and side i meet. */
export function polygonVertices(normals) {
  const k = normals.length, V = [];
  for (let i = 0; i < k; i++) V.push(meet(normals[(i + k - 1) % k], normals[i]));
  return V;
}

/** How far from a kaleidoscope's middle the point that stands for a corner at infinity lies (hyperbolic). */
export const TIP_DEPTH = 8;
/** The rim's point where two sides meet at infinity, as the null vector [x, y, 1]. */
export function rimPoint(n, m) {
  const x = n[1] * m[2] - n[2] * m[1], y = n[2] * m[0] - n[0] * m[2], w = -(n[0] * m[1] - n[1] * m[0]);
  const l = Math.hypot(x / w, y / w) || 1;
  return [x / w / l, y / w / l, 1];
}
/** The point at the distance s along the ray from the point p toward the rim's point xi = [x, y, 1]. */
export function towardRim(p, xi, s) {
  const c = -form(p, xi), e = Math.exp(-s), sh = Math.sinh(s) / c;
  return onSheet([e * p[0] + sh * xi[0], e * p[1] + sh * xi[1], e * p[2] + sh * xi[2]]);
}
/** A convex polygon [[x, y], …] of the Klein disc cut by the half-plane h0 x + h1 y <= h2. */
export function cutKlein(poly, h, eps = 1e-12) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1];
    if (sa >= -eps) {
      out.push(a);
      if (sb < -eps) { const t = sa / (sa - sb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    } else if (sb >= -eps) { const t = sa / (sa - sb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}
/** The half-plane of the Klein disc on the positive side of the geodesic with normal n: −n0 x − n1 y <= −n2. */
export const halfOf = (n) => { const s = Math.hypot(n[0], n[1]) || 1; return [-n[0] / s, -n[1] / s, -n[2] / s]; };
/** Twice the area of a polygon of the plane, positive when it is counter-clockwise. */
export const area2 = (poly) => { let s = 0; for (let i = 0, n = poly.length; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; s += a[0] * b[1] - a[1] * b[0]; } return s; };

/** The point of the polygon equally far from all its sides when there is one (a triangle's incentre); else null. */
export function incentre(normals) {
  if (normals.length !== 3) return null;
  // form(v, n_i) = s for all i: v is a multiple of the solution of N J v = (1, 1, 1)
  const [a, b, c] = normals;
  const A = [a[0], a[1], -a[2], b[0], b[1], -b[2], c[0], c[1], -c[2]];
  const d = det(A);
  const v = [
    ((A[4] * A[8] - A[5] * A[7]) - (A[1] * A[8] - A[2] * A[7]) + (A[1] * A[5] - A[2] * A[4])) / d,
    (-(A[3] * A[8] - A[5] * A[6]) + (A[0] * A[8] - A[2] * A[6]) - (A[0] * A[5] - A[2] * A[3])) / d,
    ((A[3] * A[7] - A[4] * A[6]) - (A[0] * A[7] - A[1] * A[6]) + (A[0] * A[4] - A[1] * A[3])) / d,
  ];
  return onSheet(v);
}

/** The middle of some points: their sum, put back on the sheet. */
export function middle(points) {
  const s = [0, 0, 0];
  for (const p of points) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
  return onSheet(s);
}

/** A tiny index of points of the sheet: the id of a point already stored within `tol`, or a new one. */
export class PointIndex {
  constructor(cell = 0.02, tol = 1e-6) { this.cell = cell; this.tol = tol; this.map = new Map(); this.pts = []; }
  find(p) {
    const cx = Math.round(p[0] / this.cell), cy = Math.round(p[1] / this.cell), t2 = this.tol * this.tol * (1 + p[2] * p[2]);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = this.map.get((cx + dx) + ',' + (cy + dy));
      if (!list) continue;
      for (const id of list) {
        const q = this.pts[id], ex = q[0] - p[0], ey = q[1] - p[1];
        if (ex * ex + ey * ey <= t2) return id;
      }
    }
    return -1;
  }
  add(p) {
    const found = this.find(p);
    if (found >= 0) return found;
    const id = this.pts.length, key = Math.round(p[0] / this.cell) + ',' + Math.round(p[1] / this.cell);
    this.pts.push([p[0], p[1], p[2]]);
    const list = this.map.get(key);
    if (list) list.push(id); else this.map.set(key, [id]);
    return id;
  }
}

/** The most cells a kaleidoscope with a tight search looks through (see makeKaleidoscope, `tight`). */
export const CELLS_MOST = 120000;

/**
 * The kaleidoscope of a polygon.
 *   opts.centre   (normals, verts) -> the point of T to put at the origin (default: the middle of its vertices)
 *   opts.turn     radians: T is turned by this about the origin afterwards
 *   opts.tight    the search for cells keeps to what it needs (see `margin`); without it, to what it always kept to
 *   opts.steps    the search goes no farther than so many reflections from T (without it, as far as it was asked to)
 * -> K = { k, normals, verts, orders, refl: [the reflection in side i], rho, margin, inradius, area, fold(p),
 *          cellsNear(centre, radius), cellsOver(seed, poly) }
 *      rho      how far a point of T can be from T's middle (the origin): to its farthest corner
 *      margin   how far beyond a disc the search for the cells in it looks, and how much a caller adds to a disc
 *               about some point of a cell to be sure of the cell's middle. rho is enough for both (a cell lies
 *               within rho of its middle). The four orbifolds the page was made with keep T's diameter, which is
 *               more, so that nothing of them changes; for a large polygon the difference is ten thousand cells.
 */
export function makeKaleidoscope(poly, opts = {}) {
  const k = poly.normals.length;
  // (corners at infinity: see the head of this file. `corners`: the vertices, a corner at infinity as its rim's point
  // (a null vector) while the middle is looked for, and as the point that stands for it once T is in its place)
  const ideal = poly.orders.map((m) => m === Infinity), cusped = ideal.some(Boolean);
  const corners = (N, placed) => (!cusped ? polygonVertices(N) : N.map((n, i) => {
    const m = N[(i + k - 1) % k];
    if (!ideal[i]) return meet(m, n);
    const xi = rimPoint(m, n);
    return placed ? towardRim([0, 0, 1], xi, TIP_DEPTH) : xi;
  }));
  let normals = poly.normals.map((n) => unit(n)), verts = corners(normals, false);
  const c = opts.centre ? opts.centre(normals, verts) : middle(verts);
  const A = mul(rotation(opts.turn || 0), inv(boost(c)));
  normals = normals.map((n) => unit(apply(A, n)));
  verts = corners(normals, true);
  const xi = normals.map((n, i) => (ideal[i] ? rimPoint(normals[(i + k - 1) % k], n) : null));
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    if (form(verts[j], normals[i]) < -1e-9) throw new Error('kaleido: the polygon is not convex, or its sides are not in counter-clockwise order');
  }
  const refl = normals.map((n) => reflection(n));
  // (the sides with no mirror in them: see the head of this file)
  const open = normals.map((_, i) => !!(poly.open && poly.open[i]));
  // (a kaleidoscope with a corner at infinity: diam and rho are those of its corners in the plane, 0 with none)
  let diam = 0, rho = 0;
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (!ideal[i] && !ideal[j]) diam = Math.max(diam, dist(verts[i], verts[j]));
  for (let i = 0; i < k; i++) if (!ideal[i]) rho = Math.max(rho, dist([0, 0, 1], verts[i]));
  const tight = !!opts.tight, margin = tight ? rho : diam, steps = opts.steps ?? Infinity;
  // the largest disc in T: a few steps of climbing the smallest distance to a side, from the middle
  let best = cusped ? [0, 0, 1] : middle(verts), inr = Math.min(...normals.map((n) => Math.asinh(form(best, n))));
  for (let it = 0, step = 0.25 * (cusped ? Math.max(diam, 1) : diam); it < 60; it++, step *= 0.8) {
    for (let a = 0; a < 8; a++) {
      const kx = toKlein(best), q = [kx[0] + step * 0.5 * Math.cos((a * PI) / 4), kx[1] + step * 0.5 * Math.sin((a * PI) / 4)];
      if (q[0] * q[0] + q[1] * q[1] >= 1) continue;
      const w = 1 / Math.sqrt(1 - q[0] * q[0] - q[1] * q[1]), p = [q[0] * w, q[1] * w, w];
      const r = Math.min(...normals.map((n) => Math.asinh(form(p, n))));
      if (r > inr) { inr = r; best = p; }
    }
  }
  const area = (k - 2) * PI - poly.orders.reduce((s, m) => s + PI / m, 0);

  /** The point u of T in the orbit of p, and the cell of p: p = M u. */
  function fold(p, eps = 1e-12) {
    let u = [p[0], p[1], p[2]], M = ident(), flip = 0;
    const word = [];
    for (let it = 0; it < 4000; it++) {
      let worst = -eps, side = -1;
      for (let i = 0; i < k; i++) { if (open[i]) continue; const s = form(u, normals[i]); if (s < worst) { worst = s; side = i; } }
      if (side < 0) return { u: onSheet(u), M, flip, word };
      u = apply(refl[side], u);
      M = mul(M, refl[side]);
      flip ^= 1;
      word.push(side);
    }
    throw new Error('kaleido.fold: no end (a point outside the plane?)');
  }

  /**
   * The cells whose middle lies within `radius` of `centre`, the cell of the identity first (when it is one of them),
   * nearest first after it. The search walks from cell to cell inside the disc, starting at T when T is in reach and
   * else at the cell that holds `centre` (so a cell's word is a word for it, not always a shortest one).
   */
  // (the last few searches are kept: the meshes of a tile's ladder all ask for the same disc)
  const kept = [];
  function cellsNear(centre, radius) {
    if (tight || cusped) {
      for (const k of kept) if (k.r === radius && k.c[0] === centre[0] && k.c[1] === centre[1] && k.c[2] === centre[2]) return k.out;
      const out = search(centre, radius);
      kept.push({ c: [centre[0], centre[1], centre[2]], r: radius, out });
      if (kept.length > 4) kept.shift();
      return out;
    }
    return search(centre, radius);
  }
  function search(centre, radius) {
    const index = new PointIndex(), cells = [], mid = [0, 0, 1];
    // (a tight search stops at CELLS_MOST: far out a cell can be found twice, each copy then finds its neighbours
    // again, and the search would not end. No cell the page makes comes near it: orbifolds.js, RHO_MOST)
    const most = tight || cusped ? CELLS_MOST : Infinity;
    // (How far the walk looks. A cell is the set of points nearer to its own middle than to any other cell's: the
    // side between two cells is the bisector of their middles. So along the straight way from `centre` to a middle m
    // within `radius`, every point x is in a cell whose middle is no farther from x than m is, hence no farther from
    // `centre` than m: the walk through the cells whose middles are within `radius` finds them all, and nothing has
    // to be added. A kaleidoscope with a corner at infinity needs that: its cell reaches to the rim, and no margin
    // would hold it. The others keep the margin they always had, so that nothing of them changes.)
    const reach = cusped ? radius + 1e-9 : radius + margin + 1e-9;
    let start = { M: ident(), flip: 0, word: [], mid: [0, 0, 1] };
    if (dist(mid, centre) > reach) { const f = fold(centre); start = { M: f.M, flip: f.flip, word: f.word, mid: onSheet(apply(f.M, mid)) }; }
    index.add(start.mid); cells.push(start);
    for (let h = 0; h < cells.length; h++) {
      const cell = cells[h];
      if (cell.word.length >= steps) continue;
      for (let i = 0; i < k; i++) {
        if (open[i]) continue;
        const M = mul(cell.M, refl[i]), m = onSheet(apply(M, mid));
        if (dist(m, centre) > reach) continue;
        if (index.find(m) >= 0) continue;
        index.add(m);
        cells.push({ M, flip: cell.flip ^ 1, word: cell.word.concat(i), mid: m });
        if (cells.length > most) throw new Error(`kaleido: more than ${most} cells within ${radius.toFixed(2)}: the polygon reaches too far for this search`);
      }
    }
    const out = cells.filter((c) => dist(c.mid, centre) <= radius + 1e-9);
    const first = out.findIndex((c) => c.word.length === 0);
    const rest = out.filter((c, i) => i !== first).sort((p, q) => dist(p.mid, centre) - dist(q.mid, centre));
    return first >= 0 ? [out[first], ...rest] : rest;
  }

  /**
   * The cells that meet a convex polygon of the Klein disc ([[x, y], …], counter-clockwise) in more than a hair
   * (`least`: twice a Klein area), walked across the sides from the cell that holds `seed`, a point of the polygon.
   * No radius: a tile that reaches the rim is met by finitely many cells all the same.
   */
  function cellsOver(seed, poly, least = 1e-10) {
    const f = fold(seed), index = new PointIndex(), mid = [0, 0, 1];
    const meets = (M) => {
      let q = poly;
      for (let i = 0; i < k; i++) {
        q = cutKlein(q, halfOf(apply(M, normals[i])), 1e-11);
        if (q.length < 3) return false;
      }
      return area2(q) >= least;
    };
    const cells = [{ M: f.M, flip: f.flip, word: f.word, mid: onSheet(apply(f.M, mid)) }];
    index.add(cells[0].mid);
    for (let h = 0; h < cells.length; h++) {
      const cell = cells[h];
      for (let i = 0; i < k; i++) {
        if (open[i]) continue;
        const M = mul(cell.M, refl[i]), m = onSheet(apply(M, mid));
        if (index.find(m) >= 0) continue;
        index.add(m);
        if (!meets(M)) continue;
        cells.push({ M, flip: cell.flip ^ 1, word: cell.word.concat(i), mid: m });
        if (cells.length > CELLS_MOST) throw new Error(`kaleido: more than ${CELLS_MOST} cells over one polygon`);
      }
    }
    return cells;
  }

  return { k, normals, verts, orders: poly.orders.slice(), refl, open, opened: open.some(Boolean), inCentre: best, inradius: inr, rho, margin, tight, area, fold, cellsNear, cellsOver, cusped, ideal, xi };
}
