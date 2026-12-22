// mesh.js — triangle mesh of the tile, cut along the kaleidoscope's mirror lines into rigid "pieces" that form a tree
// of hinges.  SPEC 5.2.  Plain ES module; depends only on geom.js, groups.js and fan.js. The tile is convex, and so is a
// kaleidoscope's cell: what a cell has of the tile is one piece.
//
//   buildMesh(group, domain, { density, aspect, boundaryStep }) -> Mesh
//     density       N of the fine triangulation of a kaleidoscope cell, or the number of grid steps across the longer
//                   side of the bounding box for the roll groups. 'fan': a kaleidoscope cell in rings about its middle
//                   (fan.js), for a sheet that stands on the page's ball before it is cut (folds/index.js,
//                   foldMeshOptions)
//     aspect        of a roll group's grid: how much finer it is across x than across y (default 1: squares)
//     boundaryStep  largest step of the boundary samples (default sqrt(domainArea) / 40)
//   piecesAlong(domain, locate, i, m) -> the piece of each of the m + 1 points along edge i of the tile
//
// Beyond the SPEC's fields the mesh carries:
//   m                       number of triangles
//   triCell: Uint16Array(m) the piece of every TRIANGLE (a vertex on a crease belongs to two pieces, a triangle to one)
//   cells[i].cellId         index of the kaleidoscope cell the piece lies in
//
// Things worth knowing downstream:
//   * Pieces are numbered breadth-first from the root: root === 0 and cells[i].parent < i for every i > 0.
//   * cell[v] of a vertex on a crease is the LOWEST piece index around it (the piece nearest the root).
//   * cells[i].poly lists g applied to the vertices of T in T's order, so side k of poly is side k of T (`glued[k]`);
//     for an orientation-reversing g that order is clockwise.
//   * T-coordinates u = inverse(g)(x) of a mesh vertex or boundary sample can lie a rounding error OUTSIDE T
//     (a vertex on a crease: ~1e-16; a boundary sample: up to ~1e-7, the samples are Float32). Clamp distances to
//     the sides of T at 0 before taking square roots.
//   * The rim of the mesh is exact: its vertices are the crossings of the fine edges with the tile's edges.
//   * The mesh is a disc: every edge has one or two triangles, the rim is one simple closed polygon (no T-junction,
//     no hole), every piece is connected.
//   * locate(x, y) decides by the kaleidoscope CELL of the point first (exact geometry), then by the nearest
//     triangle of that cell. Glued boundary points therefore get pieces whose cells correspond under the gluing,
//     which is what makes seams close exactly at the end of a fold. A point with no piece of its own cell within
//     0.03 sqrt(domainArea) (outside the tile, or a rounding error across a mirror edge) gets the piece of the
//     nearest triangle of the whole mesh. A point in, on or next to the tile costs a few buckets of a grid (under a
//     microsecond on the rim, about two at 0.03 sqrt(domainArea) from it). Further out the search widens with the
//     distance: a point a tile size away costs as much as a scan of all triangles (tens of microseconds).

import { IDENT, iso, apply, det, meanOf, reachFrom, boxOf, boxOfXY, twiceArea } from './geom.js';
import { elementsNear } from './groups.js';
import { fanOf, ringsFor } from './fan.js';

const S_EPS = 1e-10;          // a vertex this close to a tile edge line counts as ON it
const WELD = 1e-9;            // vertices of adjacent cells closer than this are one vertex
const NUDGE = 1e-6;           // the piece of a point of the rim is asked for this far inside the tile

// ---------------------------------------------------------------------------------------------------------------
// Fine triangulation of the kaleidoscope cell T, graded toward its sides (cached per kaleidoscope and density)
// ---------------------------------------------------------------------------------------------------------------

const templates = new WeakMap();

function fineTemplate(kaleido, N) {
  let byN = templates.get(kaleido);
  if (!byN) { byN = new Map(); templates.set(kaleido, byN); }
  let tpl = byN.get(N);
  if (tpl) return tpl;
  const T = kaleido.cell;
  const uv = [], tri = [], border = [];
  if (N === 'fan') {
    const how = ringsFor(T.length), F = fanOf(T, how.density, how.parts);
    for (const p of F.P) uv.push(p[0], p[1]);
    for (const b of F.rim) border.push(b);
    for (const t of F.tri) tri.push(t[0], t[1], t[2]);
  } else if (T.length === 3) {
    // barycentric grid (N - i - j, i, j) / N, mapped by lambda -> lambda^2 / sum(lambda^2): spacing shrinks quadratically at the sides
    const id = (i, j) => (i * (2 * N + 3 - i)) / 2 + j;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N - i; j++) {
        const k = N - i - j, s = k * k + i * i + j * j;
        const w0 = (k * k) / s, w1 = (i * i) / s, w2 = (j * j) / s;
        uv.push(w0 * T[0][0] + w1 * T[1][0] + w2 * T[2][0], w0 * T[0][1] + w1 * T[1][1] + w2 * T[2][1]);
        border.push(i === 0 || j === 0 || k === 0 ? 1 : 0);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N - i; j++) {
        tri.push(id(i, j), id(i + 1, j), id(i, j + 1));
        if (i + j <= N - 2) tri.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
    }
  } else {
    // parallelogram / rectangle: Chebyshev-like nodes (1 - cos(pi s)) / 2 in each direction
    const node = (i) => (1 - Math.cos((Math.PI * i) / N)) / 2;
    const id = (i, j) => i * (N + 1) + j;
    const ux = T[1][0] - T[0][0], uy = T[1][1] - T[0][1], vx = T[3][0] - T[0][0], vy = T[3][1] - T[0][1];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const s = node(i), t = node(j);
        uv.push(T[0][0] + s * ux + t * vx, T[0][1] + s * uy + t * vy);
        border.push(i === 0 || j === 0 || i === N || j === N ? 1 : 0);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
        if ((i + j) & 1) tri.push(a, b, d, b, c, d); else tri.push(a, b, c, a, c, d);
      }
    }
  }
  const cen = meanOf(T);
  tpl = { nv: uv.length / 2, uv: Float64Array.from(uv), tri: Uint32Array.from(tri), border: Uint8Array.from(border), cen, rad: reachFrom(T, cen) };
  byN.set(N, tpl);
  return tpl;
}

// ---------------------------------------------------------------------------------------------------------------
// Point / triangle helpers for the locator
// ---------------------------------------------------------------------------------------------------------------

function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - ax - t * dx, ey = py - ay - t * dy;
  return ex * ex + ey * ey;
}

/** Squared distance from (px, py) to the counter-clockwise triangle t of (xy, tri); 0 inside. */
function triDist2(xy, tri, t, px, py) {
  const a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2];
  const ax = xy[2 * a], ay = xy[2 * a + 1], bx = xy[2 * b], by = xy[2 * b + 1], cx = xy[2 * c], cy = xy[2 * c + 1];
  const e0 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const e1 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const e2 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  if (e0 >= 0 && e1 >= 0 && e2 >= 0) return 0;
  return Math.min(segDist2(px, py, ax, ay, bx, by), segDist2(px, py, bx, by, cx, cy), segDist2(px, py, cx, cy, ax, ay));
}

/** Uniform bucket grid over the triangles from … to - 1, for nearest-triangle queries. */
function makeGrid(xy, tri, from, to) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 3 * from; k < 3 * to; k++) {
    const x = xy[2 * tri[k]], y = xy[2 * tri[k] + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const n = Math.max(1, Math.min(24, Math.round(Math.sqrt((to - from) / 3))));
  const span = Math.max(x1 - x0, y1 - y0, 1e-12) * (1 + 1e-9);
  const inv = n / span;
  const range = (t, out) => {
    let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
    for (let e = 0; e < 3; e++) {
      const v = tri[3 * t + e], x = xy[2 * v], y = xy[2 * v + 1];
      if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
    }
    const cl = (f) => (f < 0 ? 0 : f > n - 1 ? n - 1 : f);
    out[0] = cl(Math.floor((ax - x0) * inv)); out[1] = cl(Math.floor((bx - x0) * inv));
    out[2] = cl(Math.floor((ay - y0) * inv)); out[3] = cl(Math.floor((by - y0) * inv));
  };
  const start = new Int32Array(n * n + 1), r = [0, 0, 0, 0];
  for (let t = from; t < to; t++) {
    range(t, r);
    for (let iy = r[2]; iy <= r[3]; iy++) for (let ix = r[0]; ix <= r[1]; ix++) start[iy * n + ix + 1]++;
  }
  for (let b = 0; b < n * n; b++) start[b + 1] += start[b];
  const fill = start.slice(0, n * n), items = new Int32Array(start[n * n]);
  for (let t = from; t < to; t++) {
    range(t, r);
    for (let iy = r[2]; iy <= r[3]; iy++) for (let ix = r[0]; ix <= r[1]; ix++) items[fill[iy * n + ix]++] = t;
  }
  return { x0, y0, inv, n, start, items };
}

let nearestD2 = 0;   // squared distance found by the last nearestTriangle call

/**
 * Triangle containing the point, else the nearest one, of the triangles A.from … A.to - 1. (A.grid is made at the first question.)
 * The buckets are searched in rings around the bucket of the point (for a point outside the grid: the bucket nearest
 * to it) until no bucket further out can hold anything closer. A point in or next to the mesh — a boundary sample a
 * rounding error outside the grid's bounding square included — costs one or two rings, never a scan of every triangle.
 */
function nearestTriangle(xy, tri, A, px, py) {
  if (!A.grid) A.grid = makeGrid(xy, tri, A.from, A.to);
  const g = A.grid, n = g.n, start = g.start, items = g.items, inv = g.inv;
  const fx = (px - g.x0) * inv, fy = (py - g.y0) * inv;
  const ix = fx < 0 ? 0 : fx >= n ? n - 1 : Math.floor(fx), iy = fy < 0 ? 0 : fy >= n ? n - 1 : Math.floor(fy);
  let best = -1, bd = Infinity;
  for (let r = 0; ; r++) {
    const x0 = ix - r, x1 = ix + r, y0 = iy - r, y1 = iy + r;
    const ya = y0 < 0 ? 0 : y0, yb = y1 > n - 1 ? n - 1 : y1, xa = x0 < 0 ? 0 : x0, xb = x1 > n - 1 ? n - 1 : x1;
    for (let jy = ya; jy <= yb; jy++) {
      // the top and bottom rows of the ring are whole, the rows in between contribute their two ends
      const step = jy === y0 || jy === y1 || x1 === x0 ? 1 : x1 - x0;
      for (let jx = step === 1 ? xa : x0; jx <= xb; jx += step) {
        if (jx < 0) continue;
        const b = jy * n + jx;
        for (let k = start[b]; k < start[b + 1]; k++) {
          const d = triDist2(xy, tri, items[k], px, py);
          if (d < bd) { bd = d; best = items[k]; if (d === 0) { nearestD2 = 0; return best; } }
        }
      }
    }
    // a triangle not seen yet lies beyond a wall of the block (walls on the border of the grid have nothing behind them)
    let gap = Infinity;
    if (x0 > 0 && fx - x0 < gap) gap = fx - x0;
    if (x1 < n - 1 && x1 + 1 - fx < gap) gap = x1 + 1 - fx;
    if (y0 > 0 && fy - y0 < gap) gap = fy - y0;
    if (y1 < n - 1 && y1 + 1 - fy < gap) gap = y1 + 1 - fy;
    if (gap === Infinity || (best >= 0 && bd * inv * inv <= gap * gap)) break;
  }
  nearestD2 = bd;
  return best;
}

/** The sides of a kaleidoscope cell as half-planes [nx, ny, c], nx x + ny y - c negative inside. */
function sidesOf({ poly, cen }) {
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    let nx = b[1] - a[1], ny = a[0] - b[0];
    const l = Math.hypot(nx, ny);
    nx /= l; ny /= l;
    const c = nx * a[0] + ny * a[1];
    return nx * cen[0] + ny * cen[1] - c > 0 ? [-nx, -ny, -c] : [nx, ny, c];
  });
}

/**
 * (x, y) -> its piece.  First the kaleidoscope cell that contains the point (by the cells' side half-planes: exact
 * geometry, which is what makes glued boundary points fold together exactly). A cell that the tile covers completely
 * answers at once; otherwise the piece of that cell, if a triangle of it contains — or is within `tau` of — the point. A
 * point with nothing of its own cell near it (outside the tile) gets the nearest triangle of the whole mesh.  A
 * module-level factory, so the closure keeps none of buildMesh's scratch arrays alive.
 */
function makeLocate(pieces, cellArea, xy, tri, tau) {
  if (pieces.length === 1) return () => pieces[0];
  for (const P of pieces) { P.sides = sidesOf(P); P.full = P.area > cellArea * (1 - 1e-9); P.grid = null; }
  const tau2 = tau * tau, all = { from: 0, to: tri.length / 3, grid: null };
  return (x, y) => {
    for (const P of pieces) {
      let inside = true;
      for (const [nx, ny, c] of P.sides) if (nx * x + ny * y - c > 0) { inside = false; break; }
      if (!inside) continue;
      if (P.full) return P;
      nearestTriangle(xy, tri, P, x, y);
      if (nearestD2 <= tau2) return P;
      break;
    }
    const t = nearestTriangle(xy, tri, all, x, y);
    return pieces.find((P) => t < P.to);
  };
}

/** The piece of each of the m + 1 points along edge i of the tile, at m even steps: of the point nudged toward the tile's interior. */
export function piecesAlong({ poly }, locate, i, m) {
  const a = poly[i], b = poly[(i + 1) % poly.length], [cx, cy] = meanOf(poly), out = new Uint16Array(m + 1);
  for (let j = 0; j <= m; j++) {
    const t = j / m, sx = (1 - t) * a[0] + t * b[0], sy = (1 - t) * a[1] + t * b[1];
    const dx = cx - sx, dy = cy - sy, l = Math.hypot(dx, dy);
    out[j] = locate(sx + (NUDGE * dx) / l, sy + (NUDGE * dy) / l);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The sheet: fine triangles, clipped to the tile
// ---------------------------------------------------------------------------------------------------------------

/**
 * Takes vertices (addVertex(x, y) -> its number) and triangles of them (addTriangle(a, b, c), counter-clockwise), and keeps
 * of each triangle what lies in the tile of the edges E, whose bounding box is given.
 *   isAt(v, x, y)  the vertex v is at (x, y), to WELD          count()  the triangles kept so far
 *   sheet()        { n, xy, tri }: the triangles kept, and the vertices they use in the order they use them
 */
function clipperOf(E, [bx0, by0, bx1, by1]) {
  const H = E.length, hx = Float64Array.from(E, (e) => e.nx), hy = Float64Array.from(E, (e) => e.ny), hc = Float64Array.from(E, (e) => e.c);

  // ---- vertex store: coordinates X, signed distances S to the tile's edge lines
  let cap = 4096, nv = 0;
  let X = new Float64Array(2 * cap), S = new Float64Array(H * cap);
  // om: the edge lines the vertex is outside of; oom: on or outside; st: 1 when the two are known
  let st = new Uint8Array(cap), om = new Int32Array(cap), oom = new Int32Array(cap);
  let oc = new Uint8Array(cap);     // the sides of the bounding box it is beyond
  let orig = new Uint8Array(cap);   // 1: a vertex of the fine mesh; 0: a cut point
  const grow = () => {
    const twice = (A) => { const B = new A.constructor(2 * A.length); B.set(A); return B; };
    cap *= 2;
    X = twice(X); S = twice(S); st = twice(st); om = twice(om); oom = twice(oom); oc = twice(oc); orig = twice(orig);
  };
  const addVertex = (x, y) => {
    if (nv === cap) grow();
    X[2 * nv] = x; X[2 * nv + 1] = y;
    oc[nv] = (x < bx0 ? 1 : 0) | (x > bx1 ? 2 : 0) | (y < by0 ? 4 : 0) | (y > by1 ? 8 : 0);
    orig[nv] = 1;
    return nv++;
  };
  const classify = (v) => {
    const x = X[2 * v], y = X[2 * v + 1], o = v * H;
    let m1 = 0, m2 = 0;
    for (let h = 0; h < H; h++) {
      const s = hx[h] * x + hy[h] * y - hc[h];
      S[o + h] = s;
      if (s > S_EPS) m1 |= 1 << h;
      if (s >= -S_EPS) m2 |= 1 << h;
    }
    om[v] = m1; oom[v] = m2; st[v] = 1;
  };

  // ---- cut points on edges, cached by (lower id, higher id, half-plane): both neighbours of an edge get the same vertex.
  // The cut is the crossing of the segment with the tile edge, so the rim of the mesh has its vertices on the boundary
  // and crosses every crease where the boundary does. A point of a chord (a segment between two cut points) counts as
  // ON the tile edge the chord stands for.
  const cuts = new Map();
  const cut = (p, q, h) => {
    const lo = p < q ? p : q, hi = p < q ? q : p;
    const key = (lo * 2097152 + hi) * 32 + h;
    let v = cuts.get(key);
    if (v !== undefined) return v;
    const sl = S[lo * H + h];
    const t = sl / (sl - S[hi * H + h]);
    v = addVertex(X[2 * lo] + t * (X[2 * hi] - X[2 * lo]), X[2 * lo + 1] + t * (X[2 * hi + 1] - X[2 * lo + 1]));
    orig[v] = 0;
    classify(v);
    let on = 1 << h;                                             // exactly ON the line that made it ...
    if (!orig[lo] && !orig[hi]) on |= oom[lo] & ~om[lo] & oom[hi] & ~om[hi];      // ... and a point of a chord on the chord's line
    if (on & (on - 1)) { for (let k = 0; k < H; k++) if ((on >> k) & 1) S[v * H + k] = 0; } else S[v * H + h] = 0;
    om[v] &= ~on; oom[v] |= on;
    cuts.set(key, v);
    return v;
  };

  // ---- clip one fine triangle (counter-clockwise ids a, b, c) to the tile and keep the result
  const kept = [];
  // The polygon is clipped by every edge line that one of ITS OWN vertices lies outside of, round after round, until
  // none does. Whatever happens to a fine edge is decided by that edge alone — its two ends and the cut points made on
  // it, taken in the same order — so the two triangles that share it agree on every vertex on it: no T-junction, no
  // slit. A point of a chord counts as on the tile edge the chord stands for, so cutting a chord never puts a point
  // back outside that edge, and every cut takes a part of the polygon away, so the rounds end (one is enough for a tile
  // of the page; PASSES is a guard).
  const PASSES = 8, NMAX = 120;                        // far more than ever needed: a polygon has 3 to 7 vertices
  let P = new Int32Array(2 * NMAX), Q = new Int32Array(2 * NMAX);
  const addTriangle = (a, b, c) => {
    if (oc[a] & oc[b] & oc[c]) return;                 // all three beyond one side of the tile's bounding box
    if (!st[a]) classify(a);
    if (!st[b]) classify(b);
    if (!st[c]) classify(c);
    if (oom[a] & oom[b] & oom[c]) return;              // all three on or outside one edge line
    let u = om[a] | om[b] | om[c];
    if (u === 0) { kept.push(a, b, c); return; }       // all three inside or on the boundary
    let n = 3;
    P[0] = a; P[1] = b; P[2] = c;
    for (let pass = 0; u !== 0 && n >= 3 && pass < PASSES; pass++) {
      for (let h = 0; h < H && n >= 3 && n < NMAX; h++) {
        if (!(u & (1 << h))) continue;
        let m = 0, w = 0;                              // w: the lines some vertex of the clipped polygon is outside of
        for (let i = 0; i < n; i++) {
          const p = P[i], q = P[i + 1 === n ? 0 : i + 1];
          const sp = S[p * H + h], sq = S[q * H + h];
          if (sp <= S_EPS) { Q[m++] = p; w |= om[p]; }
          if ((sp < -S_EPS && sq > S_EPS) || (sp > S_EPS && sq < -S_EPS)) { const v = cut(p, q, h); Q[m++] = v; w |= om[v]; }
        }
        const t = P; P = Q; Q = t; n = m; u = w;
      }
    }
    for (let i = 1; i + 1 < n; i++) kept.push(P[0], P[i], P[i + 1]);
  };

  return {
    addVertex, addTriangle, count: () => kept.length / 3,
    isAt: (v, x, y) => Math.abs(X[2 * v] - x) < WELD && Math.abs(X[2 * v + 1] - y) < WELD,
    sheet() {
      const vmap = new Int32Array(nv).fill(-1), tri = new Uint32Array(kept.length);
      let n = 0;
      for (let k = 0; k < kept.length; k++) {
        const v = kept[k];
        if (vmap[v] < 0) vmap[v] = n++;
        tri[k] = vmap[v];
      }
      const xy = new Float64Array(2 * n);
      for (let v = 0; v < nv; v++) if (vmap[v] >= 0) { xy[2 * vmap[v]] = X[2 * v]; xy[2 * vmap[v] + 1] = X[2 * v + 1]; }
      return { n, xy, tri };
    },
  };
}

/** The pieces of a kaleidoscope's tile: { cellId, g, poly, cen, from, to }, the cells that hold triangles of it, each with its own from … to - 1. */
function cellPieces(kal, density, [bx0, by0, bx1, by1], clip) {
  const tpl = fineTemplate(kal, density), uv = tpl.uv, tt = tpl.tri;
  const halfDiag = Math.hypot(bx1 - bx0, by1 - by0) / 2;
  const cands = elementsNear(kal.group, (bx0 + bx1) / 2, (by0 + by1) / 2, halfDiag + tpl.rad, tpl.cen[0], tpl.cen[1]);
  // tolerant weld of the vertices on cell sides: buckets of width WH, neighbours probed near bucket borders
  const WH = Math.max(1e-6, (2 * halfDiag + 4 * tpl.rad) / 4e6), wtol = WELD / WH;
  const wx = bx0 - 2 * tpl.rad - WH, wy = by0 - 2 * tpl.rad - WH;
  const weld = new Map();
  const probe = (ix, iy, x, y) => {
    const v = weld.get(ix * 4194304 + iy);
    return v !== undefined && clip.isAt(v, x, y) ? v : -1;
  };
  const borderVertex = (x, y) => {
    const fx = (x - wx) / WH, fy = (y - wy) / WH;
    const ix = Math.floor(fx), iy = Math.floor(fy), rx = fx - ix, ry = fy - iy;
    const ax = rx < wtol ? -1 : rx > 1 - wtol ? 1 : 0, ay = ry < wtol ? -1 : ry > 1 - wtol ? 1 : 0;
    let v = probe(ix, iy, x, y);
    if (v < 0 && ax) v = probe(ix + ax, iy, x, y);
    if (v < 0 && ay) v = probe(ix, iy + ay, x, y);
    if (v < 0 && ax && ay) v = probe(ix + ax, iy + ay, x, y);
    if (v < 0) { v = clip.addVertex(x, y); weld.set(ix * 4194304 + iy, v); }
    return v;
  };
  const loc = new Int32Array(tpl.nv), pieces = [];
  let cellId = 0;
  for (const k of cands) {
    const poly = kal.cell.map((p) => apply(k, p[0], p[1]));
    const [x0, y0, x1, y1] = boxOf(poly);
    if (x0 > bx1 || x1 < bx0 || y0 > by1 || y1 < by0) continue;
    const from = clip.count();
    for (let i = 0; i < tpl.nv; i++) {
      const x = k.a * uv[2 * i] + k.b * uv[2 * i + 1] + k.tx, y = k.c * uv[2 * i] + k.d * uv[2 * i + 1] + k.ty;
      loc[i] = tpl.border[i] ? borderVertex(x, y) : clip.addVertex(x, y);
    }
    const flip = det(k) < 0;
    for (let t = 0; t < tt.length; t += 3) clip.addTriangle(loc[tt[t]], loc[tt[flip ? t + 2 : t + 1]], loc[tt[flip ? t + 1 : t + 2]]);
    if (clip.count() > from) pieces.push({ cellId, g: iso(k.a, k.b, k.c, k.d, k.tx, k.ty), poly, cen: apply(k, tpl.cen[0], tpl.cen[1]), from, to: clip.count() });
    cellId++;
  }
  return pieces;
}

/** The one piece of a tile that rolls: a regular grid over the bounding box, `steps` across the longer side. */
function gridPiece(steps, aspect, [bx0, by0, bx1, by1], clip) {
  const w = bx1 - bx0, hgt = by1 - by0, step = Math.max(w, hgt) / steps;
  const gx = Math.ceil((aspect * w) / step - 1e-9), gy = Math.ceil(hgt / step - 1e-9);
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) clip.addVertex(bx0 + (i * w) / gx, by0 + (j * hgt) / gy);
  const id = (i, j) => j * (gx + 1) + i;
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      if ((i + j) & 1) { clip.addTriangle(a, b, d); clip.addTriangle(b, c, d); } else { clip.addTriangle(a, b, c); clip.addTriangle(a, c, d); }
    }
  }
  return [{ cellId: 0, g: IDENT, poly: null, from: 0, to: clip.count() }];
}

// ---------------------------------------------------------------------------------------------------------------
// buildMesh
// ---------------------------------------------------------------------------------------------------------------

/**
 * Where two pieces hang together, in the order their triangles meet: { a, b, px, py, ux, uy, t0, t1 }, the crease line of
 * the pieces a and b and how far along it they share edges.
 */
function creaseLines(pieces, xy, tri) {
  const m = tri.length / 3, own = new Uint16Array(m), lines = new Map();
  pieces.forEach((P, p) => own.fill(p, P.from, P.to));
  const meet = (p, q, lo, hi) => {
    const key = p * pieces.length + q;
    let L = lines.get(key);
    if (!L) {
      // the crease is a side of the pieces' cells: take the line from the cell polygon, not from a (possibly tiny) edge
      const { poly } = pieces[p], mx = (xy[2 * lo] + xy[2 * hi]) / 2, my = (xy[2 * lo + 1] + xy[2 * hi + 1]) / 2;
      let bestD = Infinity;
      for (let k = 0; k < poly.length; k++) {
        const u = poly[k], w = poly[(k + 1) % poly.length], dx = w[0] - u[0], dy = w[1] - u[1], l = Math.hypot(dx, dy);
        const d = Math.abs((mx - u[0]) * dy - (my - u[1]) * dx) / l;
        if (d < bestD) { bestD = d; L = { a: pieces[p], b: pieces[q], px: u[0], py: u[1], ux: dx / l, uy: dy / l, t0: Infinity, t1: -Infinity }; }
      }
      lines.set(key, L);
    }
    for (const v of [lo, hi]) {
      const t = (xy[2 * v] - L.px) * L.ux + (xy[2 * v + 1] - L.py) * L.uy;
      if (t < L.t0) L.t0 = t;
      if (t > L.t1) L.t1 = t;
    }
  };
  let tsize = 16;
  while (tsize < 6 * m) tsize *= 2;
  const mask = tsize - 1, klo = new Int32Array(tsize).fill(-1), khi = new Int32Array(tsize), kt = new Int32Array(tsize);
  for (let t = 0; t < m; t++) {
    for (let e = 0; e < 3; e++) {
      const u = tri[3 * t + e], v = tri[3 * t + (e === 2 ? 0 : e + 1)];
      const lo = u < v ? u : v, hi = u < v ? v : u;
      let s = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & mask;
      while (klo[s] !== -1 && (klo[s] !== lo || khi[s] !== hi)) s = (s + 1) & mask;
      if (klo[s] === -1) { klo[s] = lo; khi[s] = hi; kt[s] = t; } else if (own[kt[s]] !== own[t]) meet(own[kt[s]], own[t], lo, hi);
    }
  }
  return [...lines.values()];
}

/** The tree of the pieces, breadth-first from `root`, which gives every piece its index: { cells, creases } of the mesh. */
function treeOf(root, lines) {
  const seq = [], cells = [], creases = [];
  const hang = (P, parent, L) => {
    const index = (P.index = seq.push(P) - 1);
    let hinge = null;
    if (L) {
      let ax = L.px + L.t0 * L.ux, ay = L.py + L.t0 * L.uy, bx = L.px + L.t1 * L.ux, by = L.py + L.t1 * L.uy;
      // the piece (its cell) lies to the LEFT of a -> b
      if ((bx - ax) * (P.cen[1] - ay) - (by - ay) * (P.cen[0] - ax) < 0) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      hinge = { ax, ay, bx, by };
      creases.push({ a: parent, b: index, pts: Float32Array.of(ax, ay, bx, by) });
    }
    cells.push({ index, g: P.g, parity: det(P.g) > 0 ? 0 : 1, poly: P.poly, area: P.area, parent, depth: L ? cells[parent].depth + 1 : 0, hinge, cellId: P.cellId });
  };
  hang(root, -1, null);
  for (const P of seq) {
    for (const L of lines) {
      const Q = L.a === P ? L.b : L.b === P ? L.a : null;
      if (Q && Q.index === undefined) hang(Q, P.index, L);
    }
  }
  return { cells, creases };
}

export function buildMesh(group, domain, { density, aspect = 1, boundaryStep }) {
  const { size, edges, seed } = domain, kal = group.kaleido;
  const outline = domain.outline(boundaryStep || size / 40);

  // the tile's bounding box (padded: the piecewise-linear tile may stick out a hair between samples), and its sheet
  let box;
  for (const o of outline) box = boxOfXY(o.pts, box);
  const pad = 0.02 * size;
  box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  const clip = clipperOf(edges, box);
  const pieces = kal ? cellPieces(kal, density, box, clip) : gridPiece(density, aspect, box, clip);
  const { n, xy, tri } = clip.sheet(), m = tri.length / 3;
  for (const P of pieces) {
    P.area = 0;
    for (let t = P.from; t < P.to; t++) P.area += twiceArea(xy, tri[3 * t], tri[3 * t + 1], tri[3 * t + 2]) / 2;
  }

  // the tree of pieces, from the one that holds the (nudged) seed
  const pieceAt = makeLocate(pieces, kal && kal.group.domainArea, xy, tri, 0.03 * size);
  const { cells, creases } = treeOf(pieceAt(seed[0] + NUDGE * 0.3713, seed[1] + NUDGE * 0.9285), creaseLines(pieces, xy, tri));
  const locate = (x, y) => pieceAt(x, y).index;

  // per triangle its piece, and per vertex the lowest piece index among the triangles around it
  const triCell = new Uint16Array(m), cell = new Uint16Array(n).fill(65535);
  for (const P of pieces) triCell.fill(P.index, P.from, P.to);
  for (let k = 0; k < 3 * m; k++) { const p = triCell[(k / 3) | 0]; if (p < cell[tri[k]]) cell[tri[k]] = p; }

  const boundary = outline.map(({ edge: i, pts }) => ({ edge: i, cls: edges[i].cls, kind: edges[i].kind, pts, cells: piecesAlong(domain, locate, i, pts.length / 2 - 1) }));
  return { n, xy: new Float32Array(xy), cell, tri, m, triCell, cells, root: 0, locate, boundary, creases, bbox: boxOfXY(xy) };
}
