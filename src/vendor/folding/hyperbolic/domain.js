// domain.js — a tile of a hyperbolic orbifold: the Dirichlet cell of a seed p under the group G,
//     D(p) = { x : dist(x, p) <= dist(x, g p) for every g in G }.
// Pure: no DOM.
//
// It is The Folding's tile (src/domain.js) in the hyperbolic plane: a convex geodesic polygon, every edge the bisector
// of p and one neighbour g p, and g is that edge's side pairing for free. In the Klein disc a bisector is a straight
// line, { k : h · k <= h_w } with h = g p − p on the hyperboloid, so the clipping is the Euclidean one.
//
//   buildDomain(O, seed) -> D = {
//     O, seed,                        the orbifold (orbifolds.js) and the seed [x, y, w]
//     poly,                           [[kx, ky], …] counter-clockwise, KLEIN coordinates
//     verts,                          the same vertices on the hyperboloid
//     edges,                          edges[i] runs verts[i] -> verts[i + 1]:
//                                       { g, cell, kind: 'mirror' | 'cut', partner, cls, halfTurn, normal, h }
//                                       g        the element with D ∩ g(D) = this edge
//                                       kind     'mirror' when g is a reflection, else 'cut' (one side of a zipper)
//                                       partner  the edge g⁻¹ carries this one onto (itself for a mirror, a half-turn)
//                                       cls      the zipper's number, shared by the two partners; −1 for a mirror
//                                       normal   the unit normal of the edge's geodesic, pointing INTO D
//                                       h        [hx, hy, hw]: D lies in hx kx + hy ky <= hw
//     classes,                        how many zippers
//     area,                           hyperbolic
//     contains(p, eps),               p on the hyperboloid
//     centre, radius,                 a disc of the plane that holds D: its middle on the hyperboloid, hyperbolic radius
//   }
//
// A tile with a corner at infinity (an orbifold with a cusp, or with a mirror's corner at infinity: kaleido.js,
// K.cusped). It is not compact: two of its edges run to one point of the rim, side by side. Then also
//     cusped: true,   ideal[i]: is vertex i at infinity,   xi[i]: the rim's point [x, y, 1] (null elsewhere),
//     body            how far its corners in the plane are from the seed
// A surface with a funnel (kaleido.js, K.open). Its group moves no point of the plane across the waist of a funnel,
// so the Dirichlet cell runs on beyond it without end. The tile is the part of it inside the waists: the cell cut
// by the line of every open side of every cell (the surface's convex core lies on the inner side of each of them,
// and is what they leave). An edge along such a line is
//     kind: 'open', g: null, motion: { kind: 'open' }, partner: itself, cls: −1
// no copy of the tile lies across it. `area` is the core's.
//
// verts[i] and poly[i] of such a vertex are the point that STANDS FOR it, TIP_DEPTH along the ray from the seed to
// the rim's point: in the tile, a hair from both edges, less than a thousandth of the disc's radius from the rim.
// The edges' normals and `contains` are exact: they are the tile itself, all the way to the rim. `centre` is the
// seed, and `radius` reaches the standing-in points. An edge that runs to a cusp is paired by a PARABOLIC motion,
// which h2.js's classify does not know: its `motion` is { kind: 'parabolic', A, A2 } with g = I + A, A³ = 0, so that
// the motion from the identity to g is s -> I + s A + (s² − s) / 2 A² (tiling.js).

import { form, onSheet, unit, apply, inv, det, mul, matEquals, dist, toKlein, fromKlein, angleAt, classify } from './h2.js';
import { TIP_DEPTH, towardRim, halfOf } from './kaleido.js';

const MERGE = 1e-9;      // Klein distance under which two vertices are one

function clip(V, L, h, label, eps) {
  const n = V.length, outV = [], outL = [];
  const side = (v) => h[2] - h[0] * v[0] - h[1] * v[1];              // >= 0 inside
  for (let i = 0; i < n; i++) {
    const a = V[i], b = V[(i + 1) % n], sa = side(a), sb = side(b);
    if (sa >= -eps) {
      outV.push(a); outL.push(L[i]);
      if (sb < -eps) { const t = sa / (sa - sb); outV.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); outL.push(label); }
    } else if (sb >= -eps) {
      const t = sa / (sa - sb);
      outV.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); outL.push(L[i]);
    }
  }
  return [outV, outL];
}

function tidy(V, L) {
  // drop edges of no length: vertex j + 1 goes, and the edge that began there now begins at vertex j
  let changed = true;
  while (changed && V.length > 3) {
    changed = false;
    for (let j = 0; j < V.length; j++) {
      const a = V[j], b = V[(j + 1) % V.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < MERGE) {
        const k = (j + 1) % V.length;
        L[j] = L[k];
        V.splice(k, 1); L.splice(k, 1);
        changed = true;
        break;
      }
    }
  }
}

/**
 * The lines of the open sides of some cells, each once: [{ n: its unit normal, into the surface's core, h: the core's
 * half of the Klein disc, hx kx + hy ky <= hw, cell, side }].
 */
function openLines(K, cells) {
  const out = [], seen = new Set();
  if (!K.opened) return out;
  for (const c of cells) for (let i = 0; i < K.k; i++) {
    if (!K.open[i]) continue;
    const n = unit(apply(c.M, K.normals[i])), key = Math.round(n[0] * 1e6) + ',' + Math.round(n[1] * 1e6) + ',' + Math.round(n[2] * 1e6);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ n, h: halfOf(n), cell: c, side: i });
  }
  return out;
}
/** An edge of the tile along the line of an open side: no element of the group pairs it. */
const openEdge = (ln) => ({ g: null, cell: ln.cell, kind: 'open', motion: { kind: 'open' }, partner: -1, cls: -1, halfTurn: false, normal: ln.n, h: ln.h, flip: false, side: ln.side });

/** Is the motion g (orientation kept) parabolic: one fixed point, on the rim. Its trace is 3, and it is not the identity. */
const parabolic = (g) => det(g) > 0 && Math.abs(g[0] + g[4] + g[8] - 3) < 1e-9 && !matEquals(g, [1, 0, 0, 0, 1, 0, 0, 0, 1], 1e-9);
/** An edge's motion: classify's, or { kind: 'parabolic', A, A2 } (g = I + A, A2 = A²). */
function motionOf(g) {
  if (!parabolic(g)) return classify(g);
  const A = g.slice();
  A[0] -= 1; A[4] -= 1; A[8] -= 1;
  return { kind: 'parabolic', A, A2: mul(A, A) };
}

/**
 * The tile of an orbifold with a corner at infinity (see the head of this file).
 *
 * The neighbours are looked for within a reach that grows until the polygon they cut is the tile. It is the tile
 * when its area is the orbifold's: every polygon cut by some of the neighbours holds the tile, and two convex
 * polygons of one area, one inside the other, are one. The area is read from the corners' angles, 0 at a corner on
 * the rim; a polygon that still passes the rim along an arc is not closed yet.
 */
function cuspedDomain(O, p) {
  const K = O.K, off = dist(p, [0, 0, 1]);
  let far = 0;
  K.verts.forEach((v, i) => { if (!K.ideal[i]) far = Math.max(far, dist(p, v)); });
  let reach = Math.max(4.2 * K.inradius + 2 * off, 2.05 * far), V = null, L = null, near = null, found = false, onRim = null, normals = null, angles = null, area = 0, lines = [];
  for (let round = 0; round < 16 && !found; round++, reach *= 1.3) {
    // (the copy of the seed in a cell is as far from the cell's middle as the seed is from T's)
    const every = K.cellsNear(p, reach + off + 1e-9), cells = every.filter((c) => c.word.length > 0 && O.inG(c));
    lines = openLines(K, every);
    near = [];
    for (const c of cells) {
      const q = onSheet(apply(c.M, p)), d = dist(p, q);
      if (d < 1e-7 || d > reach) continue;
      near.push({ cell: c, q, d });
    }
    near.sort((a, b) => a.d - b.d);
    V = [[-2, -2], [2, -2], [2, 2], [-2, 2]]; L = [-1, -1, -1, -1];
    for (let i = 0; i < near.length; i++) {
      const q = near[i].q, h = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      near[i].h = h;
      const s = Math.hypot(h[0], h[1]) || 1;
      [V, L] = clip(V, L, [h[0] / s, h[1] / s, h[2] / s], i, 1e-11);
      if (V.length < 3) throw new Error(`${O.id}: the tile vanished while clipping`);
    }
    // (the waists of the funnels: see the head of this file)
    for (let j = 0; j < lines.length; j++) { [V, L] = clip(V, L, lines[j].h, near.length + j, 1e-11); if (V.length < 3) throw new Error(`${O.id}: the tile vanished while clipping`); }
    tidy(V, L);
    if (L.some((l) => l < 0) || V.some((v) => v[0] * v[0] + v[1] * v[1] > 1 + 1e-9)) continue;
    const n = V.length;
    onRim = V.map((v) => Math.abs(v[0] * v[0] + v[1] * v[1] - 1) <= 1e-9);
    normals = L.map((l) => (l >= near.length ? lines[l - near.length].n : unit([p[0] - near[l].q[0], p[1] - near[l].q[1], p[2] - near[l].q[2]])));
    // (the angle between two edges, from their inward normals: form(n, m) = −cos of it)
    angles = V.map((v, i) => (onRim[i] ? 0 : Math.acos(Math.max(-1, Math.min(1, -form(normals[(i + n - 1) % n], normals[i]))))));
    area = (n - 2) * Math.PI - angles.reduce((sum, a) => sum + a, 0);
    found = Math.abs(area - O.area) < 1e-6;
  }
  if (!found) throw new Error(`${O.id}: the tile was not found (its neighbours within ${reach.toFixed(1)} do not close it)`);
  const n = V.length;
  const xi = V.map((v, i) => { if (!onRim[i]) return null; const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l, 1]; });
  const verts = V.map((v, i) => (onRim[i] ? towardRim(p, xi[i], TIP_DEPTH) : fromKlein(v[0], v[1])));
  const poly = V.map((v, i) => (onRim[i] ? toKlein(verts[i]) : v));
  const edges = L.map((l, i) => {
    if (l >= near.length) return openEdge(lines[l - near.length]);
    const nb = near[l], g = nb.cell.M, h = nb.h, s = Math.hypot(h[0], h[1]) || 1, cls0 = motionOf(g);
    return { g, cell: nb.cell, kind: cls0.kind === 'reflection' ? 'mirror' : 'cut', motion: cls0, partner: -1, cls: -1,
      halfTurn: cls0.kind === 'rotation' && Math.abs(Math.abs(cls0.angle) - Math.PI) < 1e-7, normal: normals[i], h: [h[0] / s, h[1] / s, h[2] / s], flip: det(g) < 0 };
  });
  let classes = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    if (e.kind === 'mirror' || e.kind === 'open') { e.partner = i; continue; }
    if (e.partner >= 0) continue;
    const gi = inv(e.g);
    let j = -1;
    for (let k = 0; k < n; k++) if (edges[k].g && matEquals(edges[k].g, gi, 1e-7)) { j = k; break; }
    if (j < 0) throw new Error(`${O.id}: an edge of the tile has no partner`);
    e.partner = j; edges[j].partner = i;
    e.cls = edges[j].cls = classes++;
  }
  let radius = 0, body = 0;
  verts.forEach((v, i) => { const d = dist(p, v); radius = Math.max(radius, d); if (!onRim[i]) body = Math.max(body, d); });
  if (!(body > 0)) body = 2 * K.inradius;
  const contains = (x, eps = 0) => { for (const e of edges) if (form(x, e.normal) < -eps) return false; return true; };
  return { O, seed: p, poly, verts, edges, classes, angles, area, contains, centre: p.slice(), radius, cusped: true, ideal: onRim, xi, body };
}

export function buildDomain(O, seed) {
  const K = O.K, p = onSheet(seed);
  if (!(O.clearance(p) > 1e-6)) throw new Error(`${O.id}: the seed lies on a mirror or a cone point of the group`);
  if (K.cusped) return cuspedDomain(O, p);
  // The neighbours: every g p with g in G within `reach`. A neighbour farther than twice the tile's own reach from p
  // cannot cut it, so the tile is final once reach >= 2 max dist(p, vertex); start small and grow until then.
  // (A kaleidoscope that keeps its search tight, K.tight: the tile of a seed lies within twice the seed's distance to
  // the farthest point of its cell, so the neighbours that can cut it are within four times that; and a cell's middle
  // is as far from the seed's copy in it as the seed is from T's middle. For a seed on the middle that is no slack
  // at all. Without this a large cell's search ran to millions of cells.)
  const off = dist(p, [0, 0, 1]);
  let reach = K.tight ? 2.05 * Math.max(...K.verts.map((v) => dist(p, v))) : 2.1 * K.margin, V = null, L = null, near = null, lines = [];
  const slack = K.tight ? off + 1e-9 : K.margin;
  for (let round = 0; round < 8; round++) {
    const every = K.cellsNear(p, reach + slack), cells = every.filter((c) => c.word.length > 0 && O.inG(c));
    lines = openLines(K, every);
    near = [];
    for (const c of cells) {
      const q = onSheet(apply(c.M, p)), d = dist(p, q);
      if (d < 1e-7 || d > reach) continue;
      near.push({ cell: c, q, d });
    }
    near.sort((a, b) => a.d - b.d);
    V = [[-2, -2], [2, -2], [2, 2], [-2, 2]]; L = [-1, -1, -1, -1];
    for (let i = 0; i < near.length; i++) {
      const q = near[i].q, h = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      near[i].h = h;
      // scale-free tolerance: the bisector's own Klein distance
      const s = Math.hypot(h[0], h[1]) || 1;
      [V, L] = clip(V, L, [h[0] / s, h[1] / s, h[2] / s], i, 1e-11);
      if (V.length < 3) throw new Error(`${O.id}: the tile vanished while clipping`);
    }
    // (the waists of the funnels: see the head of this file)
    for (let j = 0; j < lines.length; j++) { [V, L] = clip(V, L, lines[j].h, near.length + j, 1e-11); if (V.length < 3) throw new Error(`${O.id}: the tile vanished while clipping`); }
    tidy(V, L);
    let far = Infinity;
    if (!L.some((l) => l < 0) && V.every((v) => v[0] * v[0] + v[1] * v[1] < 1)) {
      far = 0;
      for (const v of V) far = Math.max(far, dist(p, fromKlein(v[0], v[1])));
    }
    if (reach >= 2 * far + 1e-6) break;
    reach = Math.max(1.5 * reach, Number.isFinite(far) ? 2 * far + 1e-3 : 0);
  }
  if (L.some((l) => l < 0)) throw new Error(`${O.id}: the tile is not closed (too few neighbours)`);
  for (const v of V) if (v[0] * v[0] + v[1] * v[1] >= 1) throw new Error(`${O.id}: the tile reaches the rim`);
  const n = V.length, verts = V.map((v) => fromKlein(v[0], v[1]));
  const edges = L.map((l) => {
    if (l >= near.length) return openEdge(lines[l - near.length]);
    const nb = near[l], g = nb.cell.M, h = nb.h, s = Math.hypot(h[0], h[1]) || 1;
    const normal = unit([p[0] - nb.q[0], p[1] - nb.q[1], p[2] - nb.q[2]]);
    const cls0 = classify(g);
    return { g, cell: nb.cell, kind: cls0.kind === 'reflection' ? 'mirror' : 'cut', motion: cls0, partner: -1, cls: -1,
      halfTurn: cls0.kind === 'rotation' && Math.abs(Math.abs(cls0.angle) - Math.PI) < 1e-7, normal, h: [h[0] / s, h[1] / s, h[2] / s], flip: det(g) < 0 };
  });
  let classes = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    if (e.kind === 'mirror' || e.kind === 'open') { e.partner = i; continue; }
    if (e.partner >= 0) continue;
    const gi = inv(e.g);
    let j = -1;
    for (let k = 0; k < n; k++) if (edges[k].g && matEquals(edges[k].g, gi, 1e-7)) { j = k; break; }
    if (j < 0) throw new Error(`${O.id}: an edge of the tile has no partner`);
    e.partner = j; edges[j].partner = i;
    e.cls = edges[j].cls = classes++;
  }
  const angles = [];
  for (let i = 0; i < n; i++) angles.push(angleAt(verts[(i + n - 1) % n], verts[i], verts[(i + 1) % n]));
  const area = (n - 2) * Math.PI - angles.reduce((s, a) => s + a, 0);
  // a disc that holds it: about the middle of its vertices
  const mid = onSheet(verts.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));
  let radius = 0;
  for (const v of verts) radius = Math.max(radius, dist(mid, v));
  const contains = (x, eps = 0) => { for (const e of edges) if (form(x, e.normal) < -eps) return false; return true; };
  return { O, seed: p, poly: V, verts, edges, classes, angles, area, contains, centre: mid, radius };
}

/**
 * The marked points of the orbifold on the tile's boundary: the cone points (rotation centres of G) and the corner
 * points of its mirror rim. -> [{ p: [x, y, w], kind: 'cone' | 'corner', order, label, vertex (of T) }]
 */
export function tilePoints(D) {
  const O = D.O, K = O.K, out = [], seen = [];
  // (a tile that reaches the rim: the cells that meet it, found by walking over it)
  const cells = D.cusped ? K.cellsOver(D.seed, D.poly) : K.cellsNear(D.centre, D.radius + K.margin);
  for (const c of cells) {
    for (let i = 0; i < K.k; i++) {
      const f = O.features[i];
      if (!f || f.ideal) continue;
      const q = onSheet(apply(c.M, K.verts[i]));
      if (!D.contains(q, 1e-7)) continue;
      if (seen.some((s) => dist(s, q) < 1e-6)) continue;
      seen.push(q);
      out.push({ p: q, kind: f.kind, order: f.order, label: f.label, vertex: i });
    }
  }
  // A cusp, or a mirror's corner at infinity: one for each corner of the tile on the rim. It is the corner of T that
  // some cell over the tile has there; `p` is the tile's point that stands for it.
  if (D.cusped) {
    for (let v = 0; v < D.verts.length; v++) {
      if (!D.ideal[v]) continue;
      let at = -1;
      for (const c of cells) {
        for (let i = 0; i < K.k && at < 0; i++) {
          if (!K.ideal[i]) continue;
          const x = apply(c.M, K.xi[i]);
          if (Math.hypot(x[0] / x[2] - D.xi[v][0], x[1] / x[2] - D.xi[v][1]) < 1e-6) at = i;
        }
        if (at >= 0) break;
      }
      const f = at >= 0 ? O.features[at] : null;
      if (f) out.push({ p: D.verts[v], kind: f.kind, order: f.order, label: f.label, vertex: at, ideal: true, xi: D.xi[v] });
    }
  }
  return out;
}
