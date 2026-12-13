// mesh.js — a triangle mesh of a hyperbolic tile, cut along the kaleidoscope's mirrors into the rigid pieces of its
// fold. Pure: no DOM. It is The Folding's src/mesh.js in the hyperbolic plane.
//
// The pieces are the cells of the kaleidoscope that meet the tile, each cut down to the tile: in the Klein disc a
// cell and the tile are convex polygons with straight sides, so a piece is convex, and all clipping is the Euclidean
// one. T has ONE fine triangulation, graded toward its sides (the puffed pillow has a square-root profile at a glued
// side); every cell is that triangulation carried there by the cell's element, so pieces match along a crease vertex
// for vertex, and copies of the tile match along a zipper.
//
//   buildMesh(O, D, { density }) -> M = {          (density: a number, or 'fan': fineCell)
//     n, X: Float64Array(3n)       the vertices on the hyperboloid (the flat tile)
//     U: Float64Array(3n)          each vertex in T's own frame: U = (its piece's element)⁻¹ X
//     uv: Float32Array(2n)         the vertices in the Poincaré disc: the paper's coordinates the print is read at
//     piece: Uint16Array(n)        a piece that holds the vertex
//     tri: Uint32Array(3m)         counter-clockwise in the flat tile (seen from +z)
//     pieces: [{ index, cell, M, Minv, flip, poly, parent, depth, hinge }]
//                                   hinge: null for the root, else the unit normal [x, y, w] of the crease's geodesic,
//                                   pointing INTO this piece (away from its parent)
//     root,                        the piece that stays where it is: the cell that holds the seed
//     boundary: [{ edge, kind, cls, X: Float64Array(3k), piece: Uint16Array(k) }]   the tile's outline edge by edge
//     creases: [{ a, b, X: Float64Array(3k) }]    the hinge segments inside the tile (a the parent's piece, b the child's)
//     pieceOf(x)                   a piece holding the point x of the tile (hyperboloid)
//   }
//
// A cell with a corner at infinity (kaleido.js, K.cusped): its triangulation is laid out to the rim's point itself,
// and the one vertex that would lie there is the point that stands for the corner. So the points along a side are on
// the side, a cell and its mirror image still match along it vertex for vertex, and only the last triangle of each
// (some six hundredths of the disc's radius long, and thinner than a line) has an edge a hair off. The Klein picture
// crowds everything near the rim into nothing while the Poincaré picture, which is drawn, does not: so the points of
// an outline or a crease that runs to the rim are paced by the square of the way (PACE), which is even steps in what
// is drawn. The pieces of a tile that reaches the rim are found by walking over it (K.cellsOver), not within a disc.

import { form, onSheet, apply, inv, fromKlein, toKlein, toDisc, dist } from './h2.js';
import { PointIndex, towardRim } from './kaleido.js';
import { fanOf, ringsFor, along } from '../fan.js';

/**
 * A cell with a corner at infinity has a NEEDLE there, and the needle has rows: lines across it, NEEDLE_STEP apart
 * (hyperbolic), from where the cell's own triangulation thins out down to NEEDLE_DEEP beyond the cell's corners in
 * the plane. There the mesh ends: 7 from the middle of the cell, a thousandth of the disc's radius short of the rim
 * and a millionth wide. (A last triangle from there to the corner would be longer than everything before it, and in
 * the copies it is what is drawn wrong.) A row has as many points as keep them NEEDLE_APART (the mouth's number at
 * most, two at least): the closed pillow's needle is round near its mouth, and a row is half its girth; and a
 * triangle much longer than it is wide comes out turned over where the picture bends (a chord of the length L
 * strays from its arc by L² / 8 at most, in the plane's own measure, wherever it is drawn). In the tile that folds
 * (density 'fan') a row has three at least: that tile starts on the page's figure, whose end there is wide and bowed
 * out to its tip, and a row of two lay flat across it, with a crease where the flat part began.
 *
 * Why: in the tile itself a needle runs straight to the rim and is thinner than a line long before it. But round a
 * point of the rim the copies stand in a row without end (tiling.js, NEEDLE), and the k-th of them is a sliver bent
 * along a circle of the radius 1 / k of the disc's: its needle is most of what is seen of it, and the part of the
 * needle that is seen lies as deep as ln k and deeper. One long triangle down the needle is drawn as a straight
 * line where the sliver bends, and may come out turned over. A step of NEEDLE_STEP bends by that angle at most.
 */
export const NEEDLE_STEP = 0.35, NEEDLE_DEEP = 6.6, NEEDLE_APART = 0.035;

/**
 * A tile with an open edge (domain.js: a funnel's waist) has a COLLAR there: beyond the waist the surface runs on,
 * and the sheet is drawn COLLAR further (hyperbolic), in COLLAR_ROWS rows, paling as it goes (M.fade: 0 on the tile,
 * 1 at the collar's rim). A collar is the points whose foot on the waist's line is on the tile's edge: so the
 * collars of the copies along one waist lie side by side, each beyond its own tile, and cover the band beyond the
 * waist once.
 */
export const COLLAR = 0.42, COLLAR_ROWS = 5;

/**
 * The fine triangulation of T, in T's frame: { P: [[kx, ky], …] Klein points, tri: [[i, j, k], …] counter-clockwise }.
 * density 'fan': in rings about T's middle (../fan.js), for the tile that folds, which is a ball or a plate before it is cut.
 */
const fineCache = new WeakMap();
export function fineCell(K, density) {
  let per = fineCache.get(K);
  if (!per) { per = new Map(); fineCache.set(K, per); }
  if (per.has(density)) return per.get(density);
  // (a corner at infinity is laid out as the rim's point: see the head of this file)
  // (a cell with two corners at infinity, or with four corners and more: three steps at least, so that the triangles
  // at one corner at infinity do not reach another: needleRows)
  const few = K.cusped && (K.k > 3 || K.ideal.filter(Boolean).length > 1) ? 3 : 1;
  const fan = density === 'fan' ? ringsFor(K.k) : null, N = Math.max(few, fan ? fan.density : Math.round(density)), V = K.verts.map((v, i) => (K.cusped && K.ideal[i] ? [K.xi[i][0], K.xi[i][1]] : toKlein(v))), P = [], tri = [];
  if (fan) {
    const F = fanOf(V, N, fan.parts);
    for (const q of F.P) P.push(q);
    for (const t of F.tri) tri.push(t);
  } else if (K.k === 3) {
    const id = (i, j) => (i * (2 * N + 3 - i)) / 2 + j;          // i + j <= N
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
      const k = N - i - j;
      let a = (i / N) ** 2, b = (j / N) ** 2, c = (k / N) ** 2;
      const s = a + b + c; a /= s; b /= s; c /= s;
      P.push([a * V[0][0] + b * V[1][0] + c * V[2][0], a * V[0][1] + b * V[1][1] + c * V[2][1]]);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
      tri.push([id(i, j), id(i + 1, j), id(i, j + 1)]);
      if (i + j < N - 1) tri.push([id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    }
  } else if (K.k === 4) {
    const g = (i) => (1 - Math.cos((Math.PI * i) / N)) / 2, id = (i, j) => i * (N + 1) + j;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const a = g(i), b = g(j);
      P.push([(1 - a) * (1 - b) * V[0][0] + a * (1 - b) * V[1][0] + a * b * V[2][0] + (1 - a) * b * V[3][0],
        (1 - a) * (1 - b) * V[0][1] + a * (1 - b) * V[1][1] + a * b * V[2][1] + (1 - a) * b * V[3][1]]);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      // the diagonal that runs toward the nearer corner of T: the mesh keeps T's symmetry
      if ((i < N / 2) === (j < N / 2)) { tri.push([id(i, j), id(i + 1, j), id(i + 1, j + 1)]); tri.push([id(i, j), id(i + 1, j + 1), id(i, j + 1)]); }
      else { tri.push([id(i, j), id(i + 1, j), id(i, j + 1)]); tri.push([id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]); }
    }
  } else {
    // Five corners or more: a fan about the middle of T's largest disc. Ring j of the N has j steps along each side;
    // the rings crowd toward the sides (where the puffed sheet has its square-root profile) and the steps toward the
    // corners. A side's points are the same from either end, so a cell and its mirror image match along it.
    const k = K.k, c = toKlein(K.inCentre);
    const out = (j) => 1 - (1 - j / N) ** 2, along = (x) => (1 - Math.cos(Math.PI * x)) / 2;
    const id = (j, i, m) => (j === 0 ? 0 : 1 + (k * j * (j - 1)) / 2 + ((i * j + m) % (k * j)));
    P.push([c[0], c[1]]);
    for (let j = 1; j <= N; j++) for (let i = 0; i < k; i++) for (let m = 0; m < j; m++) {
      const s = along(m / j), a = V[i], b = V[(i + 1) % k], r = out(j);
      P.push([c[0] + r * (a[0] + s * (b[0] - a[0]) - c[0]), c[1] + r * (a[1] + s * (b[1] - a[1]) - c[1])]);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < k; i++) for (let m = 0; m <= j; m++) {
      tri.push([id(j, i, m), id(j + 1, i, m), id(j + 1, i, m + 1)]);
      if (m < j) tri.push([id(j, i, m), id(j + 1, i, m + 1), id(j, i, m + 1)]);
    }
  }
  if (K.cusped) {
    needleRows(K, P, tri, N, fan ? 3 : 2);
    // the vertex on the rim: the point that stands for that corner
    for (const q of P) {
      if (q[0] * q[0] + q[1] * q[1] < 1 - 1e-12) continue;
      let at = -1, bd = Infinity;
      K.xi.forEach((x, i) => { if (!x) return; const d = Math.hypot(q[0] - x[0], q[1] - x[1]); if (d < bd) { bd = d; at = i; } });
      const t = toKlein(K.verts[at]);
      q[0] = t[0]; q[1] = t[1];
    }
  }
  // make every triangle counter-clockwise
  for (const t of tri) {
    const a = P[t[0]], b = P[t[1]], c = P[t[2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) { const x = t[1]; t[1] = t[2]; t[2] = x; }
  }
  const out = { P, tri, H: P.map((p) => fromKlein(p[0], p[1])) };
  per.set(density, out);
  return out;
}

/**
 * The rows of a cell's needles (see NEEDLE_STEP): P, the Klein points, and tri, the triangles, are changed in place.
 * At each corner at infinity the triangles within a few steps of the corner's vertex are taken out (m: 4 to 6 steps
 * of a fine triangulation, where its own rows are still close; 1 of a coarse one), which leaves a mouth: a line of
 * vertices across the needle. Beyond the mouth, rows are set NEEDLE_STEP apart, their points on the geodesics from
 * the mouth to the rim's point (the ends stay on the cell's sides, which are such geodesics: a cell and its mirror
 * image still match: a mirror keeps its own points), each joined to the last. The corner's own vertex is left
 * without a triangle. fewest: the points a row has at least.
 */
function needleRows(K, P, tri, N, fewest = 2) {
  const deep = (K.rho > 0 ? K.rho : K.inradius) + NEEDLE_DEEP;
  for (let c = 0; c < K.k; c++) {
    if (!K.ideal[c]) continue;
    const xi = K.xi[c];
    let q = -1, qd = 1e-6;
    for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - xi[0], P[i][1] - xi[1]); if (d < qd) { qd = d; q = i; } }
    if (q < 0) continue;
    // how many steps of the triangulation each vertex is from the corner's
    const nb = new Map(), link = (a, b) => { if (!nb.has(a)) nb.set(a, []); nb.get(a).push(b); };
    for (const t of tri) for (let e = 0; e < 3; e++) { link(t[e], t[(e + 1) % 3]); link(t[(e + 1) % 3], t[e]); }
    const steps = new Map([[q, 0]]);
    for (let Q = [q], h = 0; h < Q.length; h++) for (const b of nb.get(Q[h]) || []) if (!steps.has(b)) { steps.set(b, steps.get(Q[h]) + 1); Q.push(b); }
    // (the tile that folds, 22 steps: a mouth of seven points, so that its needle is round where the pillow is closed)
    let m = N >= 20 ? 6 : N >= 8 ? 4 : N >= 5 ? 2 : 1;
    // (the mouth may not hold another corner at infinity)
    const onRim = (i) => P[i][0] * P[i][0] + P[i][1] * P[i][1] >= 1 - 1e-12;
    while (m > 1 && [...steps].some(([v, d]) => d === m && onRim(v))) m--;
    const keep = [], seen = new Map();
    for (const t of tri) {
      if (Math.min(steps.get(t[0]), steps.get(t[1]), steps.get(t[2])) >= m) { keep.push(t); continue; }
      for (let e = 0; e < 3; e++) {
        const a = t[e], b = t[(e + 1) % 3];
        if (steps.get(a) !== m || steps.get(b) !== m) continue;
        const key = a < b ? a + ',' + b : b + ',' + a;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
    }
    // the mouth: the edges between two vertices m steps away that one triangle taken out had; in order, end to end
    const next = new Map();
    for (const [key, n] of seen) {
      if (n !== 1) continue;
      const [a, b] = key.split(',').map(Number);
      if (!next.has(a)) next.set(a, []);
      if (!next.has(b)) next.set(b, []);
      next.get(a).push(b); next.get(b).push(a);
    }
    const ends = [...next].filter(([, l]) => l.length === 1).map(([v]) => v);
    if (ends.length !== 2 || [...next].some(([v, l]) => l.length > 2 || onRim(v))) continue;      // (no clean mouth: the cell keeps its triangles)
    const mouth = [ends[0]];
    for (let prev = -1, at = ends[0]; ;) {
      const to = next.get(at).find((v) => v !== prev);
      if (to === undefined) break;
      mouth.push(to); prev = at; at = to;
      if (mouth.length > next.size) break;
    }
    if (mouth.length !== next.size) continue;
    tri.length = 0;
    for (const t of keep) tri.push(t);
    // The rows lie on horocycles about the rim's point: the lines of one height toward it, height(p) = −ln(−form(p, xi)),
    // which grows by one for each unit along a ray to that point. So no row crosses another, whatever the shape of
    // the mouth, which is not such a line. The first is NEEDLE_STEP / 2 beyond the mouth's deepest vertex.
    const n0 = mouth.length, all = mouth.map((v) => fromKlein(P[v][0], P[v][1])), height = (x) => -Math.log(-form(x, xi));
    const top = Math.max(...all.map(height)) + NEEDLE_STEP / 2;
    // the point of the mouth at the share t of the way across it (by its vertices)
    const across = (t) => {
      const u = t * (n0 - 1), i = Math.min(n0 - 2, Math.floor(u)), f = u - i, a = P[mouth[i]], b = P[mouth[i + 1]];
      return fromKlein(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]));
    };
    const down = (x, level) => towardRim(x, xi, level - height(x));
    const far = (a, b) => dist(fromKlein(P[a][0], P[a][1]), fromKlein(P[b][0], P[b][1]));
    // Two rows joined. With as many points in each, point to point, each four-cornered piece cut the shorter way
    // (no triangle flatter than it has to be); else by the share of the way across, whichever row's next point comes first.
    // (a four-cornered piece under a bent mouth may have a corner that points inward: then only one way across lies
    // inside it. `way`: how three points stand, in the Klein picture, where a geodesic is a straight line.)
    const way = (a, b, c) => Math.sign((P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]));
    const zip = (U, W) => {
      const even = U.length === W.length, right = way(U[0], U[U.length - 1], W[0]);
      let i = 0, j = 0;
      while (i < U.length - 1 || j < W.length - 1) {
        let up;
        if (j === W.length - 1) up = true;
        else if (i === U.length - 1) up = false;
        else if (!even) up = (i + 1) / (U.length - 1) <= (j + 1) / (W.length - 1);
        else if (i !== j) up = i < j;
        else {
          const first = way(U[i], U[i + 1], W[j]) === right && way(U[i + 1], W[j + 1], W[j]) === right;
          const other = way(U[i], W[j + 1], W[j]) === right && way(U[i], U[i + 1], W[j + 1]) === right;
          up = first !== other ? first : far(U[i + 1], W[j]) <= far(U[i], W[j + 1]);
        }
        if (up) { tri.push([U[i], U[i + 1], W[j]]); i++; } else { tri.push([U[i], W[j + 1], W[j]]); j++; }
      }
    };
    let last = mouth;
    for (let r = 0; r < 60; r++) {
      const level = top + r * NEEDLE_STEP, A = down(all[0], level), B = down(all[n0 - 1], level), wide = dist(A, B);
      // (the first row has the mouth's own number, point under point: the mouth is no level line, and only so is the
      // piece between them cut safely; from then on a row has as many as keep apart, and never more than the last)
      const n = r === 0 ? n0 : Math.max(fewest, Math.min(last.length, 1 + Math.floor(wide / NEEDLE_APART))), row = [];
      for (let i = 0; i < n; i++) { const k = toKlein(i === 0 ? A : i === n - 1 ? B : down(n === n0 ? all[i] : across(i / (n - 1)), level)); P.push([k[0], k[1]]); row.push(P.length - 1); }
      zip(last, row);
      last = row;
      if (Math.min(Math.acosh(Math.max(1, A[2])), Math.acosh(Math.max(1, B[2]))) >= deep) break;
    }
  }
}

// a convex polygon [[x, y], …] cut by the half-plane h0 x + h1 y <= h2
function cut(poly, h, eps = 1e-12) {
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
const area2 = (poly) => { let s = 0; for (let i = 0, n = poly.length; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; s += a[0] * b[1] - a[1] * b[0]; } return s; };
/** The half-plane of the Klein disc on the positive side of the geodesic with normal n: −n0 x − n1 y <= −n2. */
const halfOf = (n) => { const s = Math.hypot(n[0], n[1]) || 1; return [-n[0] / s, -n[1] / s, -n[2] / s]; };

/** The stretch [t0, t1] of the Klein segment a -> b inside the convex region given by half-planes, or null. */
function inside(a, b, halves, eps = 1e-12) {
  let t0 = 0, t1 = 1;
  for (const h of halves) {
    const sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1];
    if (sa < -eps && sb < -eps) return null;
    if (sa >= -eps && sb >= -eps) continue;
    const t = sa / (sa - sb);
    if (sa < -eps) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/** A point of the Klein disc counts as near the rim from here on: 1 − |k|² under this (2.6 from the middle, and more). */
const NEAR_RIM = 0.02;
const nearRim = (q) => 1 - q[0] * q[0] - q[1] * q[1] < NEAR_RIM;
/**
 * The pace along a Klein segment whose end a, b or both lie near the rim: { at(x): the share of the way at the step
 * x in [0, 1], of(t): the step of a share }. Even steps of x are even steps of the Poincaré picture near such an end.
 */
function PACE(a, b) {
  const da = nearRim(a), db = nearRim(b);
  if (da && db) return { at: (x) => (1 - Math.cos(Math.PI * x)) / 2, of: (t) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * t))) / Math.PI, deep: true };
  if (db) return { at: (x) => 1 - (1 - x) * (1 - x), of: (t) => 1 - Math.sqrt(Math.max(0, 1 - t)), deep: true };
  if (da) return { at: (x) => x * x, of: (t) => Math.sqrt(Math.max(0, t)), deep: true };
  return { at: (x) => x, of: (t) => t, deep: false };
}

export function buildMesh(O, D, opts = {}) {
  const K = O.K, density = opts.density || 22, fine = fineCell(K, density);
  const tileHalves = D.edges.map((e) => halfOf(e.normal));
  // ---- the pieces --------------------------------------------------------------------------------------------------
  const cells = D.cusped ? K.cellsOver(D.seed, D.poly) : K.cellsNear(D.centre, D.radius + K.margin), pieces = [], index = new PointIndex();
  const byMid = new Map();
  for (const c of cells) {
    const normals = K.normals.map((n) => apply(c.M, n)), halves = normals.map(halfOf);
    let poly = D.poly.map((p) => [p[0], p[1]]);
    for (const h of halves) { poly = cut(poly, h, 1e-11); if (poly.length < 3) break; }
    if (poly.length < 3 || area2(poly) < 1e-10) continue;
    const id = pieces.length;
    pieces.push({ index: id, cell: c, M: c.M, Minv: inv(c.M), flip: c.flip, normals, halves, poly, parent: -1, depth: -1, hinge: null, hingeSide: -1, area2: area2(poly) });
    byMid.set(index.add(c.mid), id);
  }
  const pieceAt = (mid) => { const i = index.find(mid); return i >= 0 && byMid.has(i) ? byMid.get(i) : -1; };
  // adjacency across the kaleidoscope's lines, where the two cells share a stretch inside the tile
  const adj = pieces.map(() => []), creases = [];
  for (const pc of pieces) {
    for (let i = 0; i < K.k; i++) {
      if (K.open[i]) continue;                                   // (no cell lies across an open side)
      const nb = pieceAt(onSheet(apply(pc.M, apply(K.refl[i], [0, 0, 1]))));
      if (nb < 0 || nb <= pc.index) continue;
      const a = toKlein(apply(pc.M, K.verts[i])), b = toKlein(apply(pc.M, K.verts[(i + 1) % K.k]));
      const st = inside(a, b, tileHalves, 1e-11);
      if (!st || (st[1] - st[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
      const seg = [[a[0] + st[0] * (b[0] - a[0]), a[1] + st[0] * (b[1] - a[1])], [a[0] + st[1] * (b[0] - a[0]), a[1] + st[1] * (b[1] - a[1])]];
      adj[pc.index].push({ to: nb, normal: pc.normals[i], seg }); adj[nb].push({ to: pc.index, normal: pc.normals[i].map((x) => -x), seg });
    }
  }
  // the root: the cell that holds the seed
  const seedCell = K.fold(D.seed);
  let root = pieceAt(onSheet(apply(seedCell.M, [0, 0, 1])));
  if (root < 0) root = 0;
  pieces[root].depth = 0;
  for (let q = [root], h = 0; h < q.length; h++) {
    const a = q[h];
    for (const e of adj[a]) {
      const c = pieces[e.to];
      if (c.depth >= 0) continue;
      c.depth = pieces[a].depth + 1; c.parent = a;
      // the normal pointing INTO the child: adj's normal points into the piece the entry belongs to (a), so turn it
      c.hinge = e.normal.map((x) => -x);
      c.seg = e.seg;
      q.push(e.to);
    }
  }
  for (const pc of pieces) if (pc.depth < 0) throw new Error(`${O.id}: a piece of the tile is not hinged to the rest`);
  for (const pc of pieces) {
    if (pc.parent < 0) continue;
    const [a, b] = pc.seg, pace = D.cusped ? PACE(a, b) : null, m = pace && pace.deep ? 40 : 14, X = new Float64Array(3 * m);
    for (let i = 0; i < m; i++) { const t = pace ? pace.at(i / (m - 1)) : i / (m - 1), p = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])); X[3 * i] = p[0]; X[3 * i + 1] = p[1]; X[3 * i + 2] = p[2]; }
    creases.push({ a: pc.parent, b: pc.index, X });
  }
  // ---- the triangles -------------------------------------------------------------------------------------------------
  const weld = new Map(), VX = [], VP = [], T = [];
  const vertex = (kx, ky, piece) => {
    const key = Math.round(kx * 1e9) + ',' + Math.round(ky * 1e9);
    let id = weld.get(key);
    if (id === undefined) { id = VX.length; weld.set(key, id); VX.push([kx, ky]); VP.push(piece); }
    return id;
  };
  for (const pc of pieces) {
    const W = fine.H.map((u) => toKlein(apply(pc.M, u)));
    for (const t of fine.tri) {
      let a = W[t[0]], b = W[t[1]], c = W[t[2]];
      if (pc.flip) { const x = b; b = c; c = x; }               // a reflected cell: keep the triangle counter-clockwise
      let allIn = true, out = false;
      for (const h of tileHalves) {
        const sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1], sc = h[2] - h[0] * c[0] - h[1] * c[1];
        if (sa < -1e-12 && sb < -1e-12 && sc < -1e-12) { out = true; break; }
        if (sa < -1e-12 || sb < -1e-12 || sc < -1e-12) allIn = false;
      }
      if (out) continue;
      if (allIn) { T.push(vertex(a[0], a[1], pc.index), vertex(b[0], b[1], pc.index), vertex(c[0], c[1], pc.index)); continue; }
      let poly = [a, b, c];
      for (const h of tileHalves) { poly = cut(poly, h, 1e-12); if (poly.length < 3) break; }
      if (poly.length < 3 || area2(poly) < 1e-16) continue;
      const ids = poly.map((p) => vertex(p[0], p[1], pc.index));
      for (let i = 1; i + 1 < ids.length; i++) if (ids[0] !== ids[i] && ids[i] !== ids[i + 1] && ids[0] !== ids[i + 1]) T.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  // ---- the stretches of each edge of the tile, each with the piece it runs along ---------------------------------------
  const step = opts.edgeStep || 0.02, stretches = [];
  for (let i = 0; i < D.edges.length; i++) {
    const a = D.poly[i], b = D.poly[(i + 1) % D.poly.length], parts = [];
    for (const pc of pieces) {
      const st = inside(a, b, pc.halves, 1e-11);
      if (st && st[1] - st[0] > 1e-9) parts.push({ piece: pc.index, t0: st[0], t1: st[1] });
    }
    parts.sort((p, q) => p.t0 - q.t0);
    // (stretches of two cells along a kaleidoscope line overlap when the edge lies ON that line: keep the first)
    const kept = [];
    let at = 0;
    for (const p of parts) { if (p.t1 <= at + 1e-9) continue; kept.push({ piece: p.piece, t0: Math.max(p.t0, at), t1: p.t1 }); at = p.t1; }
    stretches.push(kept);
  }
  // ---- the collars: beyond an open edge the sheet runs on, and pales (see COLLAR) ----------------------------------------
  const VF = new Map(), wide = opts.collar ?? COLLAR, rows = COLLAR_ROWS;
  if (K.opened && wide > 0) {
    for (let i = 0; i < D.edges.length; i++) {
      const e = D.edges[i];
      if (e.kind !== 'open') continue;
      const a = D.poly[i], b = D.poly[(i + 1) % D.poly.length], len = dist(D.verts[i], D.verts[(i + 1) % D.verts.length]), nn = e.normal;
      for (const p of stretches[i]) {
        const m = Math.max(2, Math.ceil(((p.t1 - p.t0) * len) / Math.max(step, 0.05)) + 1), ids = [];
        for (let j = 0; j < m; j++) {
          const t = p.t0 + ((p.t1 - p.t0) * j) / (m - 1), q = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])), col = [];
          for (let r = 0; r <= rows; r++) {
            // (the point at the depth d beyond the waist, along the line at right angles to it)
            const d = (wide * r) / rows, ch = Math.cosh(d), sh = Math.sinh(d), x = onSheet([ch * q[0] - sh * nn[0], ch * q[1] - sh * nn[1], ch * q[2] - sh * nn[2]]), k = toKlein(x), id = vertex(k[0], k[1], p.piece);
            if (r > 0) VF.set(id, Math.max(VF.get(id) || 0, r / rows));
            col.push(id);
          }
          ids.push(col);
        }
        const way = (u, v, w) => (VX[v][0] - VX[u][0]) * (VX[w][1] - VX[u][1]) - (VX[v][1] - VX[u][1]) * (VX[w][0] - VX[u][0]);
        for (let j = 0; j + 1 < m; j++) for (let r = 0; r < rows; r++) {
          const A = ids[j][r], B = ids[j + 1][r], C = ids[j + 1][r + 1], E = ids[j][r + 1];
          if (way(A, B, C) + way(A, C, E) >= 0) T.push(A, B, C, A, C, E); else T.push(A, C, B, A, E, C);
        }
      }
    }
  }
  const n = VX.length, X = new Float64Array(3 * n), U = new Float64Array(3 * n), uv = new Float32Array(2 * n), piece = new Uint16Array(n);
  // (fade: how far each point has paled toward a collar's rim; null for a tile with no collar)
  const fade = VF.size ? new Float32Array(n) : null;
  for (let v = 0; v < n; v++) {
    const p = fromKlein(VX[v][0], VX[v][1]), u = apply(pieces[VP[v]].Minv, p), d = toDisc(p);
    X[3 * v] = p[0]; X[3 * v + 1] = p[1]; X[3 * v + 2] = p[2];
    U[3 * v] = u[0]; U[3 * v + 1] = u[1]; U[3 * v + 2] = u[2];
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
    piece[v] = VP[v];
    if (fade) fade[v] = VF.get(v) || 0;
  }
  // ---- the outline, edge by edge, each stretch with the piece it runs along --------------------------------------------
  const boundary = [];
  for (let i = 0; i < D.edges.length; i++) {
    const a = D.poly[i], b = D.poly[(i + 1) % D.poly.length], e = D.edges[i], kept = stretches[i];
    const xs = [], ps = [];
    const len = dist(D.verts[i], D.verts[(i + 1) % D.verts.length]);
    const pace = D.cusped ? PACE(a, b) : null;
    if (pace && pace.deep) {
      // an edge that runs to the rim: paced by what is drawn (twice its length in the Poincaré picture stands for its
      // length, which is without end)
      const A = toDisc(D.verts[i]), B = toDisc(D.verts[(i + 1) % D.verts.length]), drawn = 2.4 * Math.hypot(A[0] - B[0], A[1] - B[1]);
      for (const p of kept) {
        const x0 = pace.of(p.t0), x1 = pace.of(p.t1), m = Math.max(2, Math.ceil(((x1 - x0) * drawn) / step) + 1);
        for (let j = 0; j < m; j++) {
          const t = j === 0 ? p.t0 : j === m - 1 ? p.t1 : pace.at(x0 + ((x1 - x0) * j) / (m - 1)), q = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]));
          xs.push(q[0], q[1], q[2]); ps.push(p.piece);
        }
      }
    } else for (const p of kept) {
      const m = Math.max(2, Math.ceil(((p.t1 - p.t0) * len) / step) + 1);
      for (let j = 0; j < m; j++) {
        const x = j / (m - 1), t = p.t0 + (p.t1 - p.t0) * (density === 'fan' ? along(x) : x), q = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]));
        xs.push(q[0], q[1], q[2]); ps.push(p.piece);
      }
    }
    boundary.push({ edge: i, kind: e.kind, cls: e.cls, X: Float64Array.from(xs), piece: Uint16Array.from(ps) });
  }
  const pieceOf = (x) => {
    let best = root, worst = -Infinity;
    for (const pc of pieces) {
      let m = Infinity;
      for (const nn of pc.normals) m = Math.min(m, form(x, nn));
      if (m > worst) { worst = m; best = pc.index; }
    }
    return best;
  };
  return { O, D, n, X, U, uv, piece, fade, tri: Uint32Array.from(T), pieces, root, boundary, creases, pieceOf, density };
}
