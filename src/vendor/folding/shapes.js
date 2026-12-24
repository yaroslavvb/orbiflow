// shapes.js — the "shape prints" (src/patterns/). Pure: no DOM, no WebGL. The production form of dev/patterns/kit.js, the
// kit the designs of the round were drawn with.
//
// Why (13 Nov 2026, the owner: "come up with some patterns which are more like a comma but they fill more of the space,
// and they reuse the idea of the checkerboard by giving different tints to the two sides"): the checkerboard covers the
// paper but its marks are small and symmetric, so one cannot follow a part of the tile through the fold; the comma has
// a direction and a hand but leaves most of the surface bare. A shape print is big asymmetric marks that fill the
// surface, printed like the checkerboard (opaque paper, front teal, back sand, two tones each).
//
// The print is the ORBIT of a MOTIF, a few closed polygons, under the group:
//     W(x) = the number of polygons P of the motif and elements g of the group with x inside g(P)
//     dark  <=>  W(x) > 0
// so it is the group's by construction, whatever the motif: a pattern of the orbifold, which closes without a break
// across every seam of every cut. ("Inside" a polygon is the crossing rule, as in kit.js.) The rules a motif keeps
// (test/paisley-rules.test.js holds the seventeen prints to them):
//   * two copies g(motif), h(motif) are DISJOINT, outline to outline farther apart than the texture can run together;
//   * the polygons of one motif do not cross, touch or lie on each other, and none touches itself.
// Under these rules every outline is a line between dark and light, so the places a print is drawn agree: tone() here
// and the distance texture that src/sdf.js bakes from copiesIn (an outline INSIDE the dark would show there as a hairline).
//
//   makeShapePrint(group, { key, shapes })   -> Print
//   copiesIn(print, box)                     -> the polygons of every copy that can touch the world box [x0, y0, x1, y1],
//                                               each [x0, y0, x1, y1, ...] in world coordinates (what bakeSDF takes)
//   bakeShapes(print)                        -> the print's distance texture for the 3D renderer
//
// A Print:
//   key, kind 'shapes'
//   cell             the size of one mark in world units: sqrt(area of the motif)
//   tone(x, y)       0 (light) | 1 (dark):  W > 0
//   margin(x, y)     the distance in world units from the point to the nearest outline of ANY copy of the motif (>= 0)
//   polys            [{ pts: Float64Array [x0, y0, x1, y1, ...], box: [x0, y0, x1, y1], area }], counter-clockwise, no
//                    repeated point
//   cx, cy, R        the bounding circle of the motif (the smallest one)
//   e1, e2, inv      the lattice, and the rows of [e1 e2]^-1: (x, y) = s e1 + t e2 with s = inv[0] x + inv[1] y,
//                    t = inv[2] x + inv[3] y
//   reps             the group's coset representatives: every element is translate(m e1 + n e2) o reps[k]
//   size             sqrt(domainArea), the unit the rules are stated in
//
// Speed. tone() is called hundreds of thousands of times (the tests, the checks of the rasteriser), so
// nothing is allocated per call: for each coset representative r the point is carried back by r^-1 in one affine map
// straight into lattice coordinates (on a REDUCED basis of the lattice), reduced to the cell around the motif's centre,
// and only the few lattice translates whose bounding circle can hold it are looked at; inside a polygon's box the
// crossing test reads the edges of one horizontal slab, not the whole outline. A few million calls a second.

import { boxOfXY, polyArea } from './geom.js';
import { bakeSDF } from './sdf.js';

/** Edges per bounding box in the distance searches. */
const CHUNK = 8;

/** Gauss reduction: [ux, uy, vx, vy], a basis of the lattice of e1 and e2 with |u| <= |v| and |u.v| <= |u|^2 / 2. */
function reducedBasis(e1, e2) {
  let ux = e1[0], uy = e1[1], vx = e2[0], vy = e2[1];
  for (let it = 0; it < 200; it++) {
    if (ux * ux + uy * uy > vx * vx + vy * vy) { let t = ux; ux = vx; vx = t; t = uy; uy = vy; vy = t; }
    const m = Math.round((ux * vx + uy * vy) / (ux * ux + uy * uy));
    if (!m) break;
    vx -= m * ux; vy -= m * uy;
  }
  return [ux, uy, vx, vy];
}

/**
 * The smallest circle that holds every vertex: [cx, cy, R] (Welzl's incremental construction on a fixed shuffle;
 * R is then measured, so the circle holds the motif whatever the rounding did). A symmetry of the motif fixes its centre.
 */
function enclosingCircle(polys) {
  let n = 0;
  for (const P of polys) n += P.pts.length >> 1;
  const X = new Float64Array(n), Y = new Float64Array(n);
  let m = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const P of polys) for (let i = 0; i < P.pts.length; i += 2) {
    const x = P.pts[i], y = P.pts[i + 1];
    X[m] = x; Y[m] = y; m++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  let seed = 0x2545F491;
  for (let i = n - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    let t = X[i]; X[i] = X[j]; X[j] = t; t = Y[i]; Y[i] = Y[j]; Y[j] = t;
  }
  const eps2 = (1e-13 * Math.hypot(x1 - x0, y1 - y0)) ** 2;
  let cx = X[0], cy = Y[0], r2 = 0;
  const out = (i) => { const dx = X[i] - cx, dy = Y[i] - cy; return dx * dx + dy * dy > r2 * (1 + 1e-12) + eps2; };
  const two = (i, j) => { cx = (X[i] + X[j]) / 2; cy = (Y[i] + Y[j]) / 2; r2 = ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2) / 4; };
  for (let i = 1; i < n; i++) {
    if (!out(i)) continue;
    cx = X[i]; cy = Y[i]; r2 = 0;
    for (let j = 0; j < i; j++) {
      if (!out(j)) continue;
      two(i, j);
      for (let k = 0; k < j; k++) {
        if (!out(k)) continue;
        const bx = X[j] - X[i], by = Y[j] - Y[i], gx = X[k] - X[i], gy = Y[k] - Y[i], d = 2 * (bx * gy - by * gx);
        const b2 = bx * bx + by * by, g2 = gx * gx + gy * gy;
        if (Math.abs(d) > 1e-14 * (b2 + g2)) {
          const ux = (gy * b2 - by * g2) / d, uy = (bx * g2 - gx * b2) / d;
          cx = X[i] + ux; cy = Y[i] + uy; r2 = ux * ux + uy * uy;
        } else {                                                     // three points on a line: the two farthest apart
          const jk = (X[j] - X[k]) ** 2 + (Y[j] - Y[k]) ** 2;
          if (b2 >= g2 && b2 >= jk) two(i, j); else if (g2 >= jk) two(i, k); else two(j, k);
        }
      }
    }
  }
  const reach = (px, py) => { let r = 0; for (let i = 0; i < n; i++) { const d = Math.hypot(X[i] - px, Y[i] - py); if (d > r) r = d; } return r; };
  // never worse than the circle round the middle of the box (kit.js's), whatever rounding did to the construction
  const bx = (x0 + x1) / 2, by = (y0 + y1) / 2, Rb = reach(bx, by), R = Number.isFinite(cx + cy) ? reach(cx, cy) : Infinity;
  return R <= Rb ? [cx, cy, R] : [bx, by, Rb];
}

// ---------------------------------------------------------------------------------------------------------------
// Outlines: closed coordinate lists with the boxes of their chunks (distance searches) and their slabs (inside tests)
// ---------------------------------------------------------------------------------------------------------------

/**
 * An outline for the distance searches: X, Y of n + 1 points (the first one again at the end), moved by (-ox, -oy);
 * its box; and the boxes cb of its nc chunks of CHUNK successive edges (edge i runs from point i to point i + 1).
 */
function outlineOf(pts, ox, oy) {
  const n = pts.length >> 1, X = new Float64Array(n + 1), Y = new Float64Array(n + 1), nc = Math.ceil(n / CHUNK), cb = new Float64Array(4 * nc);
  for (let i = 0; i < n; i++) { X[i] = pts[2 * i] - ox; Y[i] = pts[2 * i + 1] - oy; }
  X[n] = X[0]; Y[n] = Y[0];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let c = 0; c < nc; c++) {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    const end = Math.min(n, (c + 1) * CHUNK);
    for (let i = c * CHUNK; i <= end; i++) {
      const x = X[i], y = Y[i];
      if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y;
    }
    cb[4 * c] = a0; cb[4 * c + 1] = b0; cb[4 * c + 2] = a1; cb[4 * c + 3] = b1;
    if (a0 < x0) x0 = a0; if (a1 > x1) x1 = a1; if (b0 < y0) y0 = b0; if (b1 > y1) y1 = b1;
  }
  return { n, X, Y, x0, y0, x1, y1, nc, cb };
}

/**
 * The slabs of an outline, for the crossing test: the box's height cut into S horizontal slabs, and for each slab the
 * edges that reach into it, as [ya, yb, xa, (xb - xa) / (yb - ya)] in D (start[s] .. start[s + 1]). A point's slab
 * holds every edge whose height range holds the point's height: the slab of a height is a monotone function of it.
 * About two edges per slab for a round shape. A comb, whose every edge runs the whole height, gets few slabs instead of
 * a table of n^2 entries (it is then as slow as counting every edge, and as right).
 */
function slabsOf(O) {
  const { n, X, Y } = O, y0 = O.y0, h = O.y1 - y0;
  let rise = 0;                                                       // the heights of all edges, in box heights: 2 for a convex shape
  for (let i = 0; i < n; i++) rise += Math.abs(Y[i + 1] - Y[i]);
  const S = Math.max(1, Math.min(2048, n >> 1, Math.floor((6 * n * h) / rise))), invH = S / h;
  const slab = (y) => { const s = ((y - y0) * invH) | 0; return s < 0 ? 0 : s >= S ? S - 1 : s; };
  const start = new Int32Array(S + 1);
  for (let i = 0; i < n; i++) {
    if (Y[i] === Y[i + 1]) continue;
    const a = slab(Math.min(Y[i], Y[i + 1])), b = slab(Math.max(Y[i], Y[i + 1]));
    for (let s = a; s <= b; s++) start[s + 1]++;
  }
  for (let s = 0; s < S; s++) start[s + 1] += start[s];
  const D = new Float64Array(4 * start[S]), fill = start.slice(0, S);
  for (let i = 0; i < n; i++) {
    if (Y[i] === Y[i + 1]) continue;
    const a = slab(Math.min(Y[i], Y[i + 1])), b = slab(Math.max(Y[i], Y[i + 1])), k = (X[i + 1] - X[i]) / (Y[i + 1] - Y[i]);
    for (let s = a; s <= b; s++) { const e = 4 * fill[s]++; D[e] = Y[i]; D[e + 1] = Y[i + 1]; D[e + 2] = X[i]; D[e + 3] = k; }
  }
  return { S, invH, start, D };
}

/** The squared distance from the point to the outline O where it is under best2, else best2. */
function outlineDist2(O, x, y, best2) {
  let dx = x < O.x0 ? O.x0 - x : x > O.x1 ? x - O.x1 : 0, dy = y < O.y0 ? O.y0 - y : y > O.y1 ? y - O.y1 : 0;
  if (dx * dx + dy * dy >= best2) return best2;
  const { cb, X, Y, n, nc } = O;
  for (let c = 0, b = 0; c < nc; c++, b += 4) {
    dx = x < cb[b] ? cb[b] - x : x > cb[b + 2] ? x - cb[b + 2] : 0;
    dy = y < cb[b + 1] ? cb[b + 1] - y : y > cb[b + 3] ? y - cb[b + 3] : 0;
    if (dx * dx + dy * dy >= best2) continue;
    const end = c * CHUNK + CHUNK < n ? c * CHUNK + CHUNK : n;
    for (let i = c * CHUNK; i < end; i++) {
      const ax = X[i], ay = Y[i], ex = X[i + 1] - ax, ey = Y[i + 1] - ay, l2 = ex * ex + ey * ey;
      let t = l2 > 0 ? ((x - ax) * ex + (y - ay) * ey) / l2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const qx = x - ax - t * ex, qy = y - ay - t * ey, d2 = qx * qx + qy * qy;
      if (d2 < best2) best2 = d2;
    }
  }
  return best2;
}

function pointSeg2(x, y, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
  let t = l2 > 0 ? ((x - ax) * ex + (y - ay) * ey) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const qx = x - ax - t * ex, qy = y - ay - t * ey;
  return qx * qx + qy * qy;
}

// ---------------------------------------------------------------------------------------------------------------
// The print
// ---------------------------------------------------------------------------------------------------------------

/** The lattice vectors w = i u + j v, none longer than `bound`, that `keep(x, y)` keeps: [[x, y, |w|], ...], shortest first. */
function latticeWithin(ux, uy, vx, vy, bound, keep) {
  const D = Math.abs(ux * vy - uy * vx), I = Math.ceil((bound * Math.hypot(vx, vy)) / D) + 1, J = Math.ceil((bound * Math.hypot(ux, uy)) / D) + 1;
  const list = [];
  for (let i = -I; i <= I; i++) for (let j = -J; j <= J; j++) {
    const x = i * ux + j * vx, y = i * uy + j * vy;
    if (keep(x, y)) list.push([x, y, Math.hypot(x, y)]);
  }
  list.sort((p, q) => p[2] - q[2]);
  return list;
}

/**
 * tone and margin of the orbit of the polygons under { e1, e2, reps }, on a private copy of the points (relative to the
 * centre of the bounding circle).
 */
function compile(polys, cx, cy, R, e1, e2, reps) {
  const [ux, uy, vx, vy] = reducedBasis(e1, e2), D = ux * vy - uy * vx, nr = reps.length;
  // per representative r: the point x -> q = r^-1(x) - centre, straight in lattice coordinates on (u, v):
  //   s = A[0] x + A[1] y + A[2],  t = A[3] x + A[4] y + A[5]      (q = s u + t v)
  // g = translate(w) o r covers x  <=>  r^-1(x) - (a lattice vector) is in the motif: the lattice is the point group's.
  const A = new Float64Array(6 * nr);
  for (let k = 0; k < nr; k++) {
    const r = reps[k], dr = r.a * r.d - r.b * r.c;
    const ia = r.d / dr, ib = -r.b / dr, ic = -r.c / dr, id = r.a / dr;                    // the inverse of the linear part
    const ox = -(ia * r.tx + ib * r.ty) - cx, oy = -(ic * r.tx + id * r.ty) - cy;
    A[6 * k] = (ia * vy - ic * vx) / D; A[6 * k + 1] = (ib * vy - id * vx) / D; A[6 * k + 2] = (ox * vy - oy * vx) / D;
    A[6 * k + 3] = (ux * ic - uy * ia) / D; A[6 * k + 4] = (ux * id - uy * ib) / D; A[6 * k + 5] = (ux * oy - uy * ox) / D;
  }
  // q is reduced to the cell C = { s u + t v : |s|, |t| <= 1/2 }; a translate q - w can lie in the bounding circle only
  // for the lattice vectors w within R of C
  const hx = (Math.abs(ux) + Math.abs(vx)) / 2, hy = (Math.abs(uy) + Math.abs(vy)) / 2;
  const rho = Math.max(Math.hypot(ux + vx, uy + vy), Math.hypot(ux - vx, uy - vy)) / 2;       // the cell's corners are this far out
  const corner = [[ux + vx, uy + vy], [vx - ux, vy - uy], [-ux - vx, -uy - vy], [ux - vx, uy - vy]].map((p) => [p[0] / 2, p[1] / 2]);
  const toCell = (x, y) => {
    const s = (x * vy - y * vx) / D, t = (ux * y - uy * x) / D;
    if (Math.abs(s) <= 0.5 && Math.abs(t) <= 0.5) return 0;
    let d2 = Infinity;
    for (let i = 0; i < 4; i++) { const p = corner[i], q = corner[(i + 1) % 4]; d2 = Math.min(d2, pointSeg2(x, y, p[0], p[1], q[0], q[1])); }
    return Math.sqrt(d2);
  };
  const slack = 1e-9 * (R + rho);
  const tl = latticeWithin(ux, uy, vx, vy, R + rho + slack, (x, y) => Math.abs(x) <= hx + R + slack && Math.abs(y) <= hy + R + slack && toCell(x, y) <= R + slack);
  const noff = 2 * tl.length, offs = new Float64Array(noff);
  tl.forEach((w, i) => { offs[2 * i] = w[0]; offs[2 * i + 1] = w[1]; });
  // margin: the copy of q itself is no farther than rho + R, so only the lattice vectors up to 2 rho + 2 R can be nearer
  const ml = latticeWithin(ux, uy, vx, vy, 2 * rho + 2 * R + slack, (x, y) => Math.hypot(x, y) <= 2 * rho + 2 * R + slack);
  const nm = ml.length, moff = new Float64Array(2 * nm), mlen = new Float64Array(nm);
  ml.forEach((w, i) => { moff[2 * i] = w[0]; moff[2 * i + 1] = w[1]; mlen[i] = w[2]; });

  const np = polys.length, outs = polys.map((P) => outlineOf(P.pts, cx, cy));
  const Q = outs.map((O) => ({ x0: O.x0, y0: O.y0, x1: O.x1, y1: O.y1, ...slabsOf(O) }));
  const R2 = R * R * (1 + 1e-9);

  const q = new Float64Array(2);
  /** q: the point carried back by the representative whose map starts at A[b], and reduced to the cell C. */
  const carryBack = (b, x, y) => {
    const s = A[b] * x + A[b + 1] * y + A[b + 2], t = A[b + 3] * x + A[b + 4] * y + A[b + 5];
    const fs = s - Math.round(s), ft = t - Math.round(t);
    q[0] = fs * ux + ft * vx; q[1] = fs * uy + ft * vy;
  };

  function winding(x, y) {
    let W = 0;
    for (let k = 0; k < nr; k++) {
      carryBack(6 * k, x, y);
      const qx = q[0], qy = q[1];
      for (let o = 0; o < noff; o += 2) {
        const px = qx - offs[o], py = qy - offs[o + 1];
        if (px * px + py * py > R2) continue;
        for (let i = 0; i < np; i++) {
          const P = Q[i];
          if (px < P.x0 || px > P.x1 || py < P.y0 || py > P.y1) continue;
          let sl = ((py - P.y0) * P.invH) | 0;
          if (sl >= P.S) sl = P.S - 1;
          const Dd = P.D, end = 4 * P.start[sl + 1];
          let inn = 0;
          for (let e = 4 * P.start[sl]; e < end; e += 4) {
            const ya = Dd[e];
            if ((ya > py) !== (Dd[e + 1] > py) && px < Dd[e + 2] + (py - ya) * Dd[e + 3]) inn ^= 1;
          }
          W += inn;
        }
      }
    }
    return W;
  }

  function margin(x, y) {
    let best = Infinity, best2 = Infinity;
    for (let k = 0; k < nr; k++) {
      carryBack(6 * k, x, y);
      const qx = q[0], qy = q[1];
      for (let o = 0; o < nm; o++) {
        if (mlen[o] - rho - R >= best) break;                         // sorted by length: all the later ones are farther still
        const px = qx - moff[2 * o], py = qy - moff[2 * o + 1], lim = best + R;
        if (px * px + py * py >= lim * lim) continue;                  // the whole copy lies within R of its centre
        for (let i = 0; i < np; i++) best2 = outlineDist2(outs[i], px, py, best2);
        best = Math.sqrt(best2);
      }
    }
    return best;
  }

  return { tone: (x, y) => (winding(x, y) > 0 ? 1 : 0), margin };
}

/**
 * The shape print of a group: the orbit of the motif `shapes` (a list of closed polygons { pts: [[x, y], ...] } in the
 * world coordinates of the group, counter-clockwise) under all of its elements. See the top of the file for the Print.
 */
export function makeShapePrint(group, { key, shapes }) {
  const { e1, e2, reps } = group, d = e1[0] * e2[1] - e1[1] * e2[0];
  const polys = shapes.map(({ pts }) => { const flat = Float64Array.from(pts.flat()); return { pts: flat, box: boxOfXY(flat), area: polyArea(pts) }; });
  const [cx, cy, R] = enclosingCircle(polys);
  return {
    key, kind: 'shapes', cell: Math.sqrt(polys.reduce((s, P) => s + P.area, 0)),
    ...compile(polys, cx, cy, R, e1, e2, reps),
    polys, cx, cy, R, e1, e2, inv: [e2[1] / d, -e2[0] / d, -e1[1] / d, e1[0] / d], reps, size: Math.sqrt(group.domainArea),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The copies of the motif near a box
// ---------------------------------------------------------------------------------------------------------------

/** The whole-number ranges [m0, m1, n0, n1] that hold every lattice vector m e1 + n e2 in the rectangle [x0, x1] x [y0, y1]. */
function latticeBounds(inv, x0, y0, x1, y1) {
  const a0 = inv[0] * x0, a1 = inv[0] * x1, b0 = inv[1] * y0, b1 = inv[1] * y1;
  const c0 = inv[2] * x0, c1 = inv[2] * x1, d0 = inv[3] * y0, d1 = inv[3] * y1;
  return [
    Math.ceil(Math.min(a0, a1) + Math.min(b0, b1) - 1e-9), Math.floor(Math.max(a0, a1) + Math.max(b0, b1) + 1e-9),
    Math.ceil(Math.min(c0, c1) + Math.min(d0, d1) - 1e-9), Math.floor(Math.max(c0, c1) + Math.max(d0, d1) + 1e-9),
  ];
}

/**
 * Every element g of the group whose copy g(motif) can touch the world box [x0, y0, x1, y1], each once. "Can touch":
 * the copy's bounding circle and the box of its polygons' boxes both meet the box, so a few of the copies listed at the
 * rim of the box stay outside it; none that reaches in is left out.
 */
function shapeElements({ e1, e2, inv, reps, polys, cx, cy, R }, [x0, y0, x1, y1]) {
  const out = [];
  const pad = 1e-12 * (R + Math.abs(x0) + Math.abs(x1) + Math.abs(y0) + Math.abs(y1)), R2 = (R * (1 + 1e-9) + pad) ** 2;   // (a hair generous)
  for (const r of reps) {
    const gx = r.a * cx + r.b * cy + r.tx, gy = r.c * cx + r.d * cy + r.ty;
    // the box of r(motif): the corners of each polygon's box carried along, cut down to the bounding circle's box
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const { box: b } of polys) {
      for (let q = 0; q < 4; q++) {
        const px = q & 1 ? b[2] : b[0], py = q & 2 ? b[3] : b[1], X = r.a * px + r.b * py + r.tx, Y = r.c * px + r.d * py + r.ty;
        if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y;
      }
    }
    bx0 = Math.max(bx0, gx - R) - pad; bx1 = Math.min(bx1, gx + R) + pad; by0 = Math.max(by0, gy - R) - pad; by1 = Math.min(by1, gy + R) + pad;
    // the translations w for which [bx0, bx1] + w meets [x0, x1], and likewise in y
    const [m0, m1, n0, n1] = latticeBounds(inv, x0 - bx1, y0 - by1, x1 - bx0, y1 - by0);
    for (let m = m0; m <= m1; m++) for (let n = n0; n <= n1; n++) {
      const wx = m * e1[0] + n * e2[0], wy = m * e1[1] + n * e2[1];
      if (bx0 + wx > x1 || bx1 + wx < x0 || by0 + wy > y1 || by1 + wy < y0) continue;
      const px = gx + wx, py = gy + wy, dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0, dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0;
      if (dx * dx + dy * dy > R2) continue;
      out.push({ a: r.a, b: r.b, c: r.c, d: r.d, tx: r.tx + wx, ty: r.ty + wy });
    }
  }
  return out;
}

/**
 * The polygons of every copy of the motif that can touch the world box (the copies of shapeElements, in its order; the
 * polygons of a copy in the order of print.polys), in world coordinates, counter-clockwise (a mirrored copy is listed
 * backwards): Float64Arrays [x0, y0, x1, y1, ...].
 */
export function copiesIn(print, box) {
  const out = [];
  for (const g of shapeElements(print, box)) {
    const flip = g.a * g.d - g.b * g.c < 0;
    for (const { pts: p } of print.polys) {
      const n = p.length >> 1, pts = new Float64Array(2 * n);
      for (let k = 0; k < n; k++) {
        const i = flip ? n - 1 - k : k;
        pts[2 * k] = g.a * p[2 * i] + g.b * p[2 * i + 1] + g.tx; pts[2 * k + 1] = g.c * p[2 * i] + g.d * p[2 * i + 1] + g.ty;
      }
      out.push(pts);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The texture: what the 3D renderer prints (render3d.js setStyle({ print: { mode: 3, ..., tex } }))
// ---------------------------------------------------------------------------------------------------------------

/** The side, in texels, of a baked texture. A megabyte; a power of two (the mip levels then nest). */
const BAKE_SIZE = 1024;
/** The range of a baked texture in texel pitches (a pitch: the longer side of a texel). */
const BAKE_RANGE = 6;
/** How many textures bakeShapes keeps: the ones asked for last (the 17 groups' would be 17 MB). */
const BAKE_KEEP = 6;

const baked = [];                                                     // [{ print, tex }], the one asked for last at the end

/**
 * The print's signed-distance texture over one cell of its lattice (src/sdf.js bakeSDF over every copy of the motif
 * that comes within the range of the cell), as the renderer's third print mode takes it:
 *   { size, data, range, origin, e1, e2 }
 *   data            Uint8Array(size * size): texel (i, j) at index j * size + i, its centre at the world point
 *                   origin + ((i + 0.5) / size) e1 + ((j + 0.5) / size) e2; 128 on an outline, below it in the dark tone,
 *                   sd = (value - 128) / 127 * range (src/sdf.js). Never write into it: the renderer keeps it by
 *                   reference and restores a lost context from it.
 *   e1, e2          the cell of the TEXTURE: a reduced basis of the print's lattice (the two shortest vectors, between
 *                   60 and 120 degrees apart), NOT always the group's e1, e2 — *x is given on a rhombus of 21 degrees,
 *                   whose texels would be slivers. The texture repeats under both, as the print does.
 *   origin          the corner of the cell whose middle is the centre of the motif (any point would do)
 *   range           BAKE_RANGE times the longer side of a texel, in world units
 * The same object every time for the same print, while it is among the BAKE_KEEP textures asked for last (the renderer
 * uploads a texture when the data array is another one: asking again per frame costs nothing); a print that was dropped
 * is baked again when it comes back, a few milliseconds. (The data is baked when it is first read, as print.js's is.)
 * What a texture of 1024 holds: a texel is 0.0015 (o) to 0.0036 (*632) tile sizes; a mark or a gap thinner than about
 * two texels is not held.
 */
export function bakeShapes(print) {
  const at = baked.findIndex((k) => k.print === print);
  if (at >= 0) { baked.push(...baked.splice(at, 1)); return baked.at(-1).tex; }
  const [ux, uy, vx, vy] = reducedBasis(print.e1, print.e2);
  const range = BAKE_RANGE * (Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy)) / BAKE_SIZE);
  const ox = print.cx - (ux + vx) / 2, oy = print.cy - (uy + vy) / 2;
  // every copy that comes within the range of the cell: those that can touch the cell's box, widened by the range
  const x0 = ox + Math.min(0, ux, vx, ux + vx), x1 = ox + Math.max(0, ux, vx, ux + vx), y0 = oy + Math.min(0, uy, vy, uy + vy), y1 = oy + Math.max(0, uy, vy, uy + vy);
  const pad = range * (1 + 1e-9);
  let data = null;
  const tex = { size: BAKE_SIZE, get data() { return (data ??= bakeSDF(tex, copiesIn(print, [x0 - pad, y0 - pad, x1 + pad, y1 + pad]))); }, range, origin: [ox, oy], e1: [ux, uy], e2: [vx, vy] };
  baked.push({ print, tex });
  if (baked.length > BAKE_KEEP) baked.shift();
  return tex;
}
