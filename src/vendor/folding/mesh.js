// mesh.js — triangle mesh of the tile, cut along the kaleidoscope's mirror lines into rigid "pieces" that form a tree
// of hinges.  SPEC 5.2.  Plain ES module; depends only on geom.js, groups.js and fan.js. The tile is a plain cut (its
// warp the identity, domain.js makeWarp): The Folding's paths for a wavy cut left this file on Sun 13 Dec 2026.
//
//   buildMesh(group, domain, { density, aspect, boundaryStep, draft } = {}) -> Mesh
//     density       N of the fine triangulation of a kaleidoscope cell (default 22), or the number of grid steps
//                   across the longer side of the bounding box for the roll groups (default 56). 'fan': a
//                   kaleidoscope cell in rings about its middle (fan.js), for a sheet that stands on the page's ball
//                   before it is cut (folds/index.js, foldMeshOptions)
//     aspect        of a roll group's grid: how much finer it is across x than across y (default 1: squares)
//     boundaryStep  largest step of the boundary samples, straight coordinates (default sqrt(domainArea) / 40)
//     draft         true: a quick mesh for the frames of a drag (finding #12): DRAFT_DENSITY of the density it would
//                   have (about 0.42 of the triangles, 2-2.5 times as fast); the same structure (a disc, pieces, tree,
//                   locate, boundary) and the same boundary samples. Build the full mesh again when the drag ends.
//                   (A roll fold rebuilds a mesh it finds too coarse unless its opts say { density: false }.)
//
// Beyond the SPEC's fields the mesh carries:
//   m                       number of triangles
//   triCell: Uint16Array(m) the piece of every TRIANGLE (a vertex on a crease belongs to two pieces, a triangle to one)
//   cells[i].cellId         index of the kaleidoscope cell the piece lies in (pieces of one cell share g, poly, cellId)
//   group, domain
//
// Things worth knowing downstream:
//   * Pieces are numbered breadth-first from the root: root === 0 and cells[i].parent < i for every i > 0.
//   * cell[v] of a vertex on a crease is the LOWEST piece index around it (the piece nearest the root).
//   * cells[i].poly lists g applied to the vertices of T in T's order, so side k of poly is side k of T (`glued[k]`);
//     for an orientation-reversing g that order is clockwise. Pieces of one cell share the same g object: do not mutate.
//   * T-coordinates u = inverse(g)(x) of a mesh vertex or boundary sample can lie a rounding error OUTSIDE T
//     (a vertex on a crease: ~1e-16; a boundary sample: up to ~1e-7, the samples are Float32). Clamp distances to
//     the sides of T at 0 before taking square roots.
//   * The rim of the mesh is exact: its vertices are the crossings of the fine edges with the tile's edges.
//   * The mesh is a disc: every edge has one or two triangles, the rim is one simple closed polygon (no T-junction,
//     no hole), every piece is connected.
//   * A piece can be very small (a lobe a few 1e-7 wide when the cut is almost tangent to a crease). Its triangles
//     may be degenerate in Float32 `xy` (zero area): guard normalisations.
//   * hinge {ax, ay, bx, by} spans the shared crease segment; for a micro-lobe it is padded to 1e-3 sqrt(domainArea)
//     so the two points always define the line well.
//   * locate(x, y) decides by the kaleidoscope CELL of the point first (exact geometry), then by the nearest
//     triangle of that cell. Glued boundary points therefore get pieces whose cells correspond under the gluing,
//     which is what makes seams close exactly at the end of a fold. A point with no piece of its own cell within
//     0.03 sqrt(domainArea) (outside the tile, or a rounding error across a mirror edge) gets the piece of the
//     nearest triangle of the whole mesh. A point in, on or next to the tile costs a few buckets of a grid (under a
//     microsecond on the rim, about two at 0.03 sqrt(domainArea) from it). Further out the search widens with the
//     distance: a point a tile size away costs as much as a scan of all triangles (tens of microseconds).

import { IDENT, apply, det, meanOf, reachFrom, boxOf, twiceArea } from './geom.js';
import { elementsNear } from './groups.js';
import { fanOf, ringsFor } from './fan.js';

const S_EPS = 1e-10;          // a vertex this close (straight coordinates) to a tile edge line counts as ON it
const WELD = 1e-9;            // vertices of adjacent cells closer than this are one vertex
// Pieces smaller than this are numerical dust and are dropped with their triangles. (The SPEC says 1e-10; a real
// micro-lobe at a nearly degenerate tile corner can be smaller than that, and dropping it would leave the boundary
// points inside it without a piece in their own cell, so only true dust goes.)
const MIN_PIECE_AREA = 1e-13;
const NUDGE = 1e-6;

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

/** Uniform bucket grid over a list of triangles, for nearest-triangle queries. */
function makeGrid(xy, tri, list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < list.length; k++) {
    for (let e = 0; e < 3; e++) {
      const v = tri[3 * list[k] + e], x = xy[2 * v], y = xy[2 * v + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const n = Math.max(1, Math.min(24, Math.round(Math.sqrt(list.length / 3))));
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
  for (let k = 0; k < list.length; k++) {
    range(list[k], r);
    for (let iy = r[2]; iy <= r[3]; iy++) for (let ix = r[0]; ix <= r[1]; ix++) start[iy * n + ix + 1]++;
  }
  for (let b = 0; b < n * n; b++) start[b + 1] += start[b];
  const fill = start.slice(0, n * n), items = new Int32Array(start[n * n]);
  for (let k = 0; k < list.length; k++) {
    range(list[k], r);
    for (let iy = r[2]; iy <= r[3]; iy++) for (let ix = r[0]; ix <= r[1]; ix++) items[fill[iy * n + ix]++] = list[k];
  }
  return { x0, y0, inv, n, start, items };
}

let nearestD2 = 0;   // squared distance found by the last nearestTriangle call

/**
 * Triangle containing the point, else the nearest one. `A` = {tris: Int32Array of triangle indices, grid: null}.
 * The buckets are searched in rings around the bucket of the point (for a point outside the grid: the bucket nearest
 * to it) until no bucket further out can hold anything closer. A point in or next to the mesh — a boundary sample a
 * rounding error outside the grid's bounding square included — costs one or two rings, never a scan of every triangle.
 */
function nearestTriangle(xy, tri, A, px, py) {
  if (!A.grid) A.grid = makeGrid(xy, tri, A.tris);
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

/**
 * locate(x, y) -> piece.  First the kaleidoscope cell that contains the point (by the cells' side half-planes: exact
 * geometry, which is what makes glued boundary points fold together exactly). A cell that the tile covers completely
 * answers at once; otherwise the piece of that cell's triangle containing — or within `tau` of — the point. A point
 * with nothing of its own cell near it (outside the tile, or in a region too small to be meshed) gets the nearest
 * triangle of the whole mesh.  A module-level factory, so the closure keeps none of buildMesh's scratch arrays alive.
 */
function makeLocate(cellInfo, xy64, tri, triCell, nPieces, tau) {
  if (nPieces === 1) return () => 0;
  const nInfo = cellInfo.length, tau2 = tau * tau;
  let all = null;
  return (x, y) => {
    for (let i = 0; i < nInfo; i++) {
      const C = cellInfo[i];
      let inside = true;
      for (let s = 0; s < C.k; s++) if (C.nx[s] * x + C.ny[s] * y - C.c[s] > 0) { inside = false; break; }
      if (!inside) continue;
      if (C.full) return C.pieces[0];
      const t = nearestTriangle(xy64, tri, C, x, y);
      if (nearestD2 <= tau2) return triCell[t];
      break;
    }
    if (!all) all = { tris: Int32Array.from({ length: triCell.length }, (_, t) => t), grid: null };
    return triCell[nearestTriangle(xy64, tri, all, x, y)];
  };
}

// ---------------------------------------------------------------------------------------------------------------
// buildMesh
// ---------------------------------------------------------------------------------------------------------------

/** The density factor of a draft mesh (see the header). */
export const DRAFT_DENSITY = 0.65;

export function buildMesh(group, domain, { density, aspect = 1, boundaryStep, draft = false } = {}) {
  const thin = draft ? DRAFT_DENSITY : 1;
  const warp = domain.warp;
  const E = domain.edges, H = E.length;
  const hx = new Float64Array(H), hy = new Float64Array(H), hc = new Float64Array(H);
  for (let h = 0; h < H; h++) { hx[h] = E[h].nx; hy[h] = E[h].ny; hc[h] = E[h].c; }
  const size = Math.sqrt(group.domainArea);
  const outline = domain.outline(boundaryStep || size / 40);

  // bounding box of the tile (padded: the piecewise-linear tile may stick out a hair between samples)
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const o of outline) {
    for (let i = 0; i < o.pts.length; i += 2) {
      const x = o.pts[i], y = o.pts[i + 1];
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
  }
  const pad = 0.02 * size;
  bx0 -= pad; by0 -= pad; bx1 += pad; by1 += pad;

  // ---- vertex store: actual coordinates X, straight coordinates Y, signed distances S to the tile's edge lines
  let cap = 4096, nv = 0;
  let X = new Float64Array(2 * cap), Y = new Float64Array(2 * cap), S = new Float64Array(H * cap);
  // om: the edge lines the vertex is outside of; oom: on or outside
  let st = new Uint8Array(cap), om = new Int32Array(cap), oom = new Int32Array(cap);
  let oc = new Uint8Array(cap);
  let orig = new Uint8Array(cap);   // 1: a vertex of the fine mesh; 0: a cut point
  const grow = () => {
    cap *= 2;
    const cp = (A, B) => { B.set(A); return B; };
    X = cp(X, new Float64Array(2 * cap)); Y = cp(Y, new Float64Array(2 * cap)); S = cp(S, new Float64Array(H * cap));
    st = cp(st, new Uint8Array(cap)); om = cp(om, new Int32Array(cap)); oom = cp(oom, new Int32Array(cap));
    oc = cp(oc, new Uint8Array(cap)); orig = cp(orig, new Uint8Array(cap));
  };
  const addVertex = (x, y) => {
    if (nv === cap) grow();
    X[2 * nv] = x; X[2 * nv + 1] = y;
    oc[nv] = (x < bx0 ? 1 : 0) | (x > bx1 ? 2 : 0) | (y < by0 ? 4 : 0) | (y > by1 ? 8 : 0);
    orig[nv] = 1;
    return nv++;
  };
  const tmp = [0, 0];
  const classify = (v, y0, y1) => {
    Y[2 * v] = y0; Y[2 * v + 1] = y1;
    let m1 = 0, m2 = 0;
    const o = v * H;
    for (let h = 0; h < H; h++) {
      const s = hx[h] * y0 + hy[h] * y1 - hc[h];
      S[o + h] = s;
      if (s > S_EPS) m1 |= 1 << h;
      if (s >= -S_EPS) m2 |= 1 << h;
    }
    om[v] = m1; oom[v] = m2; st[v] = 1;
  };
  const prep = (v) => {
    if (st[v]) return;
    classify(v, X[2 * v], X[2 * v + 1]);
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
    const y0 = Y[2 * lo] + t * (Y[2 * hi] - Y[2 * lo]), y1 = Y[2 * lo + 1] + t * (Y[2 * hi + 1] - Y[2 * lo + 1]);
    v = addVertex(X[2 * lo] + t * (X[2 * hi] - X[2 * lo]), X[2 * lo + 1] + t * (X[2 * hi + 1] - X[2 * lo + 1]));
    orig[v] = 0;
    classify(v, y0, y1);
    let on = 1 << h;                                             // exactly ON the line that made it ...
    if (!orig[lo] && !orig[hi]) on |= oom[lo] & ~om[lo] & oom[hi] & ~om[hi];      // ... and a point of a chord on the chord's line
    if (on & (on - 1)) { for (let k = 0; k < H; k++) if ((on >> k) & 1) S[v * H + k] = 0; } else S[v * H + h] = 0;
    om[v] &= ~on; oom[v] |= on;
    cuts.set(key, v);
    return v;
  };

  // ---- clip one fine triangle (counter-clockwise ids a, b, c) to the tile and emit the result
  const triOut = [], triCellOut = [];
  const minArea2 = 1e-20;     // drops only what is degenerate to rounding (collinear fans); thin lobes keep their triangles
  const emit = (a, b, c, cellId) => {
    if (twiceArea(X, a, b, c) > minArea2) { triOut.push(a, b, c); triCellOut.push(cellId); }
  };
  // The polygon is clipped by every edge line that one of ITS OWN vertices lies outside of, round after round, until
  // none does. Whatever happens to a fine edge is decided by that edge alone — its two ends and the cut points made on
  // it, taken in the same order — so the two triangles that share it agree on every vertex on it: no T-junction, no
  // slit. A point of a chord counts as on the tile edge the chord stands for, so cutting a chord never puts a point
  // back outside that edge, and every cut takes a part of the polygon away, so the rounds end (two or three at most;
  // PASSES is a guard).
  const PASSES = 8, NMAX = 120;                        // far more than ever needed: a polygon has 3 to 7 vertices
  let P = new Int32Array(2 * NMAX), Q = new Int32Array(2 * NMAX);
  const addTriangle = (a, b, c, cellId) => {
    if (oc[a] & oc[b] & oc[c]) return;                 // all three beyond one side of the tile's bounding box
    prep(a); prep(b); prep(c);
    if (oom[a] & oom[b] & oom[c]) return;              // all three on or outside one edge line
    let u = om[a] | om[b] | om[c];
    if (u === 0) { emit(a, b, c, cellId); return; }    // all three inside or on the boundary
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
    for (let i = 1; i + 1 < n; i++) emit(P[0], P[i], P[i + 1], cellId);
  };

  // ---- cells and their fine triangles
  const kal = group.kaleido;
  const cellList = [];        // {g, poly, cen}
  if (kal) {
    const N = density === 'fan' ? density : Math.max(2, Math.round(thin * (density || 22)));
    const tpl = fineTemplate(kal, N);
    const T = kal.cell;
    const halfDiag = Math.hypot(bx1 - bx0, by1 - by0) / 2;
    const cands = elementsNear(kal.group, (bx0 + bx1) / 2, (by0 + by1) / 2, halfDiag + tpl.rad, tpl.cen[0], tpl.cen[1]);
    // tolerant weld of the vertices on cell sides: buckets of width WH, neighbours probed near bucket borders
    const WH = Math.max(1e-6, (2 * halfDiag + 4 * tpl.rad) / 4e6), wtol = WELD / WH;
    const wx = bx0 - 2 * tpl.rad - WH, wy = by0 - 2 * tpl.rad - WH;
    const weld = new Map();
    const probe = (ix, iy, x, y) => {
      const v = weld.get(ix * 4194304 + iy);
      return v !== undefined && Math.abs(X[2 * v] - x) < WELD && Math.abs(X[2 * v + 1] - y) < WELD ? v : -1;
    };
    const borderVertex = (x, y) => {
      const fx = (x - wx) / WH, fy = (y - wy) / WH;
      const ix = Math.floor(fx), iy = Math.floor(fy), rx = fx - ix, ry = fy - iy;
      const ax = rx < wtol ? -1 : rx > 1 - wtol ? 1 : 0, ay = ry < wtol ? -1 : ry > 1 - wtol ? 1 : 0;
      let v = probe(ix, iy, x, y);
      if (v < 0 && ax) v = probe(ix + ax, iy, x, y);
      if (v < 0 && ay) v = probe(ix, iy + ay, x, y);
      if (v < 0 && ax && ay) v = probe(ix + ax, iy + ay, x, y);
      if (v < 0) { v = addVertex(x, y); weld.set(ix * 4194304 + iy, v); }
      return v;
    };
    const loc = new Int32Array(tpl.nv);
    for (const k of cands) {
      const poly = T.map((p) => apply(k, p[0], p[1]));
      const [x0, y0, x1, y1] = boxOf(poly);
      if (x0 > bx1 || x1 < bx0 || y0 > by1 || y1 < by0) continue;
      const cellId = cellList.length;
      cellList.push({ g: { a: k.a, b: k.b, c: k.c, d: k.d, tx: k.tx, ty: k.ty }, poly, cen: apply(k, tpl.cen[0], tpl.cen[1]) });
      const uv = tpl.uv;
      for (let i = 0; i < tpl.nv; i++) {
        const x = k.a * uv[2 * i] + k.b * uv[2 * i + 1] + k.tx, y = k.c * uv[2 * i] + k.d * uv[2 * i + 1] + k.ty;
        loc[i] = tpl.border[i] ? borderVertex(x, y) : addVertex(x, y);
      }
      const tt = tpl.tri, flip = det(k) < 0;
      for (let t = 0; t < tt.length; t += 3) {
        const a = loc[tt[t]], b = loc[tt[flip ? t + 2 : t + 1]], c = loc[tt[flip ? t + 1 : t + 2]];
        addTriangle(a, b, c, cellId);
      }
    }
  } else {
    // one pseudo-cell: a regular grid over the bounding box, ~56 steps across the longer side
    const steps = Math.max(2, Math.round(thin * (density || 56)));
    const w = bx1 - bx0, hgt = by1 - by0, step = Math.max(w, hgt) / steps;
    const gx = Math.max(1, Math.ceil((aspect * w) / step - 1e-9)), gy = Math.max(1, Math.ceil(hgt / step - 1e-9));
    cellList.push({ g: { ...IDENT }, poly: null, cen: [(bx0 + bx1) / 2, (by0 + by1) / 2] });
    for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) addVertex(bx0 + (i * w) / gx, by0 + (j * hgt) / gy);
    const id = (i, j) => j * (gx + 1) + i;
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
        if ((i + j) & 1) { addTriangle(a, b, d, 0); addTriangle(b, c, d, 0); } else { addTriangle(a, b, c, 0); addTriangle(a, c, d, 0); }
      }
    }
  }

  // ---- pieces: connected components of triangles that share an edge within one cell; hinges across cells
  let m = triCellOut.length;
  const triPiece = new Int32Array(m);        // provisional piece id per triangle
  let nPieces = 1;
  const hingeList = [];                      // t1, t2, lo, hi  (triangles of different cells sharing the edge lo-hi)
  if (kal) {
    const uf = new Int32Array(m);
    for (let t = 0; t < m; t++) uf[t] = t;
    const find = (t) => { while (uf[t] !== t) { uf[t] = uf[uf[t]]; t = uf[t]; } return t; };
    let tsize = 16;
    while (tsize < 6 * m) tsize *= 2;
    const mask = tsize - 1, klo = new Int32Array(tsize).fill(-1), khi = new Int32Array(tsize), kt = new Int32Array(tsize);
    for (let t = 0; t < m; t++) {
      for (let e = 0; e < 3; e++) {
        const u = triOut[3 * t + e], v = triOut[3 * t + (e === 2 ? 0 : e + 1)];
        const lo = u < v ? u : v, hi = u < v ? v : u;
        let s = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & mask;
        while (klo[s] !== -1 && (klo[s] !== lo || khi[s] !== hi)) s = (s + 1) & mask;
        if (klo[s] === -1) { klo[s] = lo; khi[s] = hi; kt[s] = t; continue; }
        const t2 = kt[s];
        if (triCellOut[t2] === triCellOut[t]) { const r1 = find(t), r2 = find(t2); if (r1 !== r2) uf[r1] = r2; } else hingeList.push(t2, t, lo, hi);
      }
    }
    const idOf = new Map();
    for (let t = 0; t < m; t++) {
      const r = find(t);
      let id = idOf.get(r);
      if (id === undefined) { id = idOf.size; idOf.set(r, id); }
      triPiece[t] = id;
    }
    nPieces = idOf.size;
  }
  const pieceArea = new Float64Array(nPieces), pieceCell = new Int32Array(nPieces);
  for (let t = 0; t < m; t++) {
    const a = triOut[3 * t], b = triOut[3 * t + 1], c = triOut[3 * t + 2];
    pieceArea[triPiece[t]] += twiceArea(X, a, b, c) / 2;
    pieceCell[triPiece[t]] = triCellOut[t];
  }

  // ---- drop dust pieces, compact triangles and vertices
  const alive = new Int32Array(nPieces).fill(-1);
  let nAlive = 0;
  for (let p = 0; p < nPieces; p++) if (pieceArea[p] >= MIN_PIECE_AREA) alive[p] = nAlive++;
  const vmap = new Int32Array(nv).fill(-1);
  let mAlive = 0;
  for (let t = 0; t < m; t++) if (alive[triPiece[t]] >= 0) mAlive++;
  const tri = new Uint32Array(3 * mAlive), triCell = new Uint16Array(mAlive);
  let n = 0, mm = 0;
  for (let t = 0; t < m; t++) {
    const p = alive[triPiece[t]];
    if (p < 0) continue;
    for (let e = 0; e < 3; e++) {
      const v = triOut[3 * t + e];
      if (vmap[v] < 0) vmap[v] = n++;
      tri[3 * mm + e] = vmap[v];
    }
    triCell[mm++] = p;
  }
  m = mm;
  const xy64 = new Float64Array(2 * n);
  for (let v = 0; v < nv; v++) if (vmap[v] >= 0) { xy64[2 * vmap[v]] = X[2 * v]; xy64[2 * vmap[v] + 1] = X[2 * v + 1]; }
  const pArea = new Float64Array(nAlive), pCell = new Int32Array(nAlive);
  for (let p = 0; p < nPieces; p++) if (alive[p] >= 0) { pArea[alive[p]] = pieceArea[p]; pCell[alive[p]] = pieceCell[p]; }
  nPieces = nAlive;

  // ---- hinge segments between pieces (all shared edges of two pieces lie on one crease line: keep their extent)
  const links = new Map();        // a * nPieces + b (a < b) -> {a, b, px, py, ux, uy, t0, t1}
  for (let i = 0; i < hingeList.length; i += 4) {
    // provisional ids were assigned before compaction: go through `alive`
    const pa = alive[triPiece[hingeList[i]]], pb = alive[triPiece[hingeList[i + 1]]];
    if (pa < 0 || pb < 0 || pa === pb) continue;
    const lo = hingeList[i + 2], hi = hingeList[i + 3];
    const a = Math.min(pa, pb), b = Math.max(pa, pb), key = a * nPieces + b;
    let L = links.get(key);
    if (!L) {
      // the crease is a side of the pieces' cells: take the line from the cell polygon, not from a (possibly tiny) edge
      const q = cellList[pCell[a]].poly, mx = (X[2 * lo] + X[2 * hi]) / 2, my = (X[2 * lo + 1] + X[2 * hi + 1]) / 2;
      let bestD = Infinity;
      for (let k = 0; k < q.length; k++) {
        const u = q[k], w = q[(k + 1) % q.length], dx = w[0] - u[0], dy = w[1] - u[1], l = Math.hypot(dx, dy);
        const d = Math.abs((mx - u[0]) * dy - (my - u[1]) * dx) / l;
        if (d < bestD) { bestD = d; L = { a, b, px: u[0], py: u[1], ux: dx / l, uy: dy / l, t0: Infinity, t1: -Infinity }; }
      }
      links.set(key, L);
    }
    for (const v of [lo, hi]) {
      const t = (X[2 * v] - L.px) * L.ux + (X[2 * v + 1] - L.py) * L.uy;
      if (t < L.t0) L.t0 = t;
      if (t > L.t1) L.t1 = t;
    }
  }
  const adj = Array.from({ length: nPieces }, () => []);
  const minHinge = 1e-3 * size;   // a micro-lobe's hinge still spans a usable segment of its crease line
  for (const L of links.values()) {
    if (L.t1 - L.t0 < minHinge) { const mid = (L.t0 + L.t1) / 2; L.t0 = mid - minHinge / 2; L.t1 = mid + minHinge / 2; }
    adj[L.a].push(L); adj[L.b].push(L);
  }

  // ---- locator: the kaleidoscope cell of a point by its side half-planes, then (several pieces in one cell) its nearest triangle
  const cellInfo = [];            // cells that hold pieces: {cellId, nx, ny, c, pieces, tris, grid}
  const infoOf = new Map();
  for (let p = 0; p < nPieces; p++) {
    let C = infoOf.get(pCell[p]);
    if (!C) {
      const cl = cellList[pCell[p]];
      C = { cellId: pCell[p], k: 0, nx: [], ny: [], c: [], pieces: [], tris: null, grid: null, fill: 0, full: false };
      if (cl.poly) {
        const q = cl.poly, k = q.length;
        for (let i = 0; i < k; i++) {
          const a = q[i], b = q[(i + 1) % k];
          let nx = b[1] - a[1], ny = a[0] - b[0];
          const l = Math.hypot(nx, ny);
          nx /= l; ny /= l;
          let c = nx * a[0] + ny * a[1];
          if (nx * cl.cen[0] + ny * cl.cen[1] - c > 0) { nx = -nx; ny = -ny; c = -c; }
          C.nx.push(nx); C.ny.push(ny); C.c.push(c);
        }
        C.k = k;
      }
      infoOf.set(pCell[p], C);
      cellInfo.push(C);
    }
    C.pieces.push(p);
  }
  // a cell that the tile covers completely (one piece with the whole cell's area) needs no search; the others
  // keep the list of their triangles
  const cellArea = kal ? kal.group.domainArea : 0;
  for (const C of cellInfo) C.full = C.k > 0 && C.pieces.length === 1 && pArea[C.pieces[0]] > cellArea * (1 - 1e-9);
  if (cellInfo.some((C) => !C.full)) {
    const count = new Map();
    for (let t = 0; t < m; t++) { const id = pCell[triCell[t]]; count.set(id, (count.get(id) || 0) + 1); }
    for (const C of cellInfo) { C.tris = C.full ? null : new Int32Array(count.get(C.cellId)); C.fill = 0; }
    for (let t = 0; t < m; t++) { const C = infoOf.get(pCell[triCell[t]]); if (C.tris) C.tris[C.fill++] = t; }
  }
  const locateRaw = makeLocate(cellInfo, xy64, tri, triCell, nPieces, 0.03 * size);

  // ---- tree: breadth-first from the piece that holds the (nudged) warped seed
  warp.fwd(domain.seed[0], domain.seed[1], tmp);
  const rootRaw = locateRaw(tmp[0] + NUDGE * 0.3713, tmp[1] + NUDGE * 0.9285);
  const order = new Int32Array(nPieces).fill(-1);   // provisional -> final
  const seq = [];                                   // final -> provisional
  const parentRaw = new Int32Array(nPieces).fill(-1), depth = new Int32Array(nPieces), hingeRaw = new Array(nPieces).fill(null);
  const visit = (p, par, L) => { order[p] = seq.length; seq.push(p); parentRaw[p] = par; depth[p] = par < 0 ? 0 : depth[par] + 1; hingeRaw[p] = L; };
  const bfs = (from) => {
    for (let i = from; i < seq.length; i++) {
      const p = seq[i];
      for (const L of adj[p]) { const q = L.a === p ? L.b : L.a; if (order[q] < 0) visit(q, p, L); }
    }
  };
  visit(rootRaw, -1, null);
  bfs(0);
  // numerical dust can leave a piece unattached: hinge it to a tree piece across its nearest crease line
  for (let p = 0; p < nPieces; p++) {
    if (order[p] >= 0) continue;
    const C = infoOf.get(pCell[p]), cl = cellList[pCell[p]];
    let bestSide = -1, bestPar = rootRaw, bestD = Infinity, lo = Infinity, hi = -Infinity;
    for (let s = 0; s < C.k; s++) {
      // the cell across side s, and a tree piece in it
      const mx = cl.cen[0] - 2 * (C.nx[s] * cl.cen[0] + C.ny[s] * cl.cen[1] - C.c[s]) * C.nx[s];
      const my = cl.cen[1] - 2 * (C.nx[s] * cl.cen[0] + C.ny[s] * cl.cen[1] - C.c[s]) * C.ny[s];
      const D = cellInfo.find((F) => Math.hypot(cellList[F.cellId].cen[0] - mx, cellList[F.cellId].cen[1] - my) < 1e-6);
      const par = D ? D.pieces.find((q) => order[q] >= 0) : undefined;
      if (par === undefined) continue;
      let dmin = Infinity;
      for (let t = 0; t < m; t++) {
        if (triCell[t] !== p) continue;
        for (let e = 0; e < 3; e++) {
          const v = tri[3 * t + e];
          dmin = Math.min(dmin, Math.abs(C.nx[s] * xy64[2 * v] + C.ny[s] * xy64[2 * v + 1] - C.c[s]));
        }
      }
      if (dmin < bestD) { bestD = dmin; bestSide = s; bestPar = par; }
    }
    const s = bestSide < 0 ? 0 : bestSide;
    const ux = -C.ny[s], uy = C.nx[s], px = C.nx[s] * C.c[s], py = C.ny[s] * C.c[s];
    for (let t = 0; t < m; t++) {
      if (triCell[t] !== p) continue;
      for (let e = 0; e < 3; e++) {
        const v = tri[3 * t + e], tt = (xy64[2 * v] - px) * ux + (xy64[2 * v + 1] - py) * uy;
        if (tt < lo) lo = tt;
        if (tt > hi) hi = tt;
      }
    }
    const from = seq.length;
    visit(p, bestPar, { a: bestPar, b: p, px, py, ux, uy, t0: lo, t1: hi });
    bfs(from);
  }

  // ---- final piece records, in breadth-first order
  for (let t = 0; t < m; t++) triCell[t] = order[triCell[t]];
  for (const C of cellInfo) C.pieces = C.pieces.map((p) => order[p]);
  const cells = [], creases = [];
  for (let i = 0; i < nPieces; i++) {
    const p = seq[i], cl = cellList[pCell[p]], L = hingeRaw[p];
    let hinge = null;
    if (L) {
      let ax = L.px + L.t0 * L.ux, ay = L.py + L.t0 * L.uy, bx = L.px + L.t1 * L.ux, by = L.py + L.t1 * L.uy;
      // the piece (its cell) lies to the LEFT of a -> b
      if ((bx - ax) * (cl.cen[1] - ay) - (by - ay) * (cl.cen[0] - ax) < 0) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      hinge = { ax, ay, bx, by };
      creases.push({ a: order[parentRaw[p]], b: i, pts: Float32Array.of(ax, ay, bx, by) });
    }
    cells.push({
      index: i, g: cl.g, parity: det(cl.g) > 0 ? 0 : 1, poly: cl.poly, area: pArea[p],
      parent: parentRaw[p] < 0 ? -1 : order[parentRaw[p]], depth: depth[p], hinge, cellId: pCell[p],
    });
  }
  const root = 0;
  const locate = locateRaw;

  // ---- per-vertex piece (lowest piece index among the triangles around the vertex), positions, bounding box
  const cell = new Uint16Array(n).fill(65535);
  for (let t = 0; t < m; t++) {
    for (let e = 0; e < 3; e++) { const v = tri[3 * t + e]; if (triCell[t] < cell[v]) cell[v] = triCell[t]; }
  }
  const xy = new Float32Array(xy64);
  let mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity;
  for (let v = 0; v < n; v++) {
    const x = xy64[2 * v], y = xy64[2 * v + 1];
    if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
  }

  // ---- the tile outline per edge, each point with the piece of the point nudged toward the tile's interior
  const [ccx, ccy] = meanOf(domain.poly);
  const boundary = outline.map((o) => {
    const i = o.edge, a = domain.poly[i], b = domain.poly[(i + 1) % H], k = o.pts.length / 2;
    const pc = new Uint16Array(k);
    for (let j = 0; j < k; j++) {
      const t = j / (k - 1);
      const sx = (1 - t) * a[0] + t * b[0], sy = (1 - t) * a[1] + t * b[1];
      const dx = ccx - sx, dy = ccy - sy, l = Math.hypot(dx, dy) || 1;
      warp.fwd(sx + (NUDGE * dx) / l, sy + (NUDGE * dy) / l, tmp);
      pc[j] = locateRaw(tmp[0], tmp[1]);
    }
    return { edge: i, cls: E[i].cls, kind: E[i].kind, pts: o.pts, cells: pc };
  });

  return {
    n, xy, cell, tri, m, triCell,
    cells, root, locate, boundary, creases, bbox: [mx0, my0, mx1, my1], group, domain,
  };
}
