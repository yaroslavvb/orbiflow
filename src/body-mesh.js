// body-mesh.js — the closed body of a surface as one mesh whose points know their places in the pattern, and the knife that cuts such a mesh finer.
//
// The page has a closed figure for a surface as it opens: the smooth bodies with two and with three holes (handle-shape.js), the cushion of a surface
// that has cone points alone (hyp-pillow-domain.js), and for the others the ball with its tubes (skin-sheet.js). Each is one sheet laid over the whole surface with its edges sewn: a point of a sewn edge is
// there twice, at one place of the body and at two places of the pattern, which a motion of the pattern carries onto each other.
// Pure: no DOM, no WebGL.
//
//   closedBody(model)  -> { X, N, P, tri, n, size, middle, smooth, eye, up } | null     the figure of the surface as it opens, kept for each surface
//        X, N     each point of the body and its normal, outward; oo and ooo as the page's own mesh has them (double-mesh.js, at(1)), the others in
//                 the figure's own world
//        P        its place (a vector of the hyperboloid) about the middle of the sheet: so the numbers stay short
//        tri      its triangles, counter-clockwise in the pattern
//        size     the radius of the ball that holds it; middle: that ball's middle
//        centre   the motion that carries such a place into the home frame of the surface as it opens
//        eye, up  where the home eye is seen from the body, and what is up there (unit vectors)
//        weld     for each point the first that is the same one of the surface: over a sewn edge there are two. home: the model of the surface as it opens
//        laid(model)  oo and ooo: { P, centre } of another model that is cut as the surface opens, with the sliders elsewhere; null for one that is cut otherwise
//        id, stand  which of the page's printed drawings it is (printed-shapes.js), and how that one is turned in the picture (printed-unfold.js); none for the ball with its tubes
//   createKnife({ X, N, P, tri, weld }) -> { n, count, X, N, P, tri, pt(i), each(of), cut(f, which, name), hold(i), mend(), done() }     the mesh, to be cut finer: see below
//   partedAt(v, m, first) -> triangles     a triangle parted at points on its edges
//   sewn(X, eps)       -> for each point the first one that stands where it does
//   litAsOne(X, tri, weld, way) -> the normals of a closed mesh, sewn points lit as one (over a cross-cap each with its own side out)

import { DOUBLE, doubleDomain } from './double-domain.js';
import { TRIPLE, tripleDomain } from './triple-domain.js';
import { openingSheet } from './handle-domain.js';
import { handleWorld } from './unfold-handle-cell.js';
import { evenEnds, handleSheet, laySheet } from './handle-sheet.js';
import { handleShape } from './handle-shape.js';
import { createHypPillowMesh, hypPillowDomain } from './hyp-pillow-domain.js';
import { apply, det, dist, FLIP_Y, inv, mul, toOrigin, unitPt } from './hyp.js';
import { laidByTiles, sewnAsLaid, sidesOver, tilesUnder } from './body-tiles.js';
import { makeModel, sigOf, sigToken } from './model.js';
import { printedUnfold } from './printed-unfold.js';
import { HOME_EYE } from './round-plate.js';
import { skinMap } from './skin-map.js';
import { createSheet } from './skin-cut.js';
import { wornShape } from './skin-sheet.js';
import { axesOf, qmul, rollQ, viewOf } from './turn.js';

// ---- a mesh that is cut finer -------------------------------------------------------------------------------------------

/** A list of numbers that grows. */
function growing(from, Kind) {
  let a = Kind.from(from), n = a.length;
  return { get a() { return a; }, get n() { return n; }, push(x) { if (n === a.length) { const b = new Kind(2 * n + 16); b.set(a); a = b; } a[n++] = x; }, done: () => a.slice(0, n) };
}

/** A cut that passes a point nearer than this share of an edge goes through the point: no sliver is left, which the least bend of the print would turn over. */
const SNUG = 0.18;
/** But a point stays where it is, and the cut goes by beside it, where a triangle about it would be left with less than this share of its area by that: a thin one would be turned over. */
const SPOILT = 0.2;
/**
 * The hyperbolic triangle's area, near enough for telling which way round it lies and how large it is: from its corners' places in P, at a, b and c. As its first corner sees it: far down a
 * cusp the places have numbers of ten thousand, and a triangle worked out from their products was turned over or not as their last digits had it.
 */
export const areaOf = (P, a, b, c) => {
  const x = P[a], y = P[a + 1], k = 1 / (1 + P[a + 2]), g = (x * P[b] + y * P[b + 1]) * k - P[b + 2], h = (x * P[c] + y * P[c + 1]) * k - P[c + 2];
  const bx = P[b] + g * x, by = P[b + 1] + g * y, cx = P[c] + h * x, cy = P[c + 1] + h * y, bz = Math.sqrt(1 + bx * bx + by * by), cz = Math.sqrt(1 + cx * cx + cy * cy);
  return (2 * (bx * cy - by * cx)) / (1 + bz + cz + bz * cz - bx * cx - by * cy);
};
/** Two points on the two copies of a sewn edge are one where the same line of the pattern made them and they are no farther from each other than SAME, as a share of the edge; or whatever made them, where they are as near as ONE. */
const SAME = 0.04, ONE = 1e-5;
/** Two points, whichever comes first, in a number. */
const SPAN = 4194304, pairOf = (a, b) => (a < b ? a * SPAN + b : b * SPAN + a);

/**
 * The mesh under the knife.
 *   cut(f, which, name)   cuts the triangles along f = 0: f gives a number for each point (each(of) makes it), and is given 0 for each new one; `which` says of a
 *                   triangle, by its number, whether the cut goes through it (all, if it is left out). Its neighbours are parted where the cut ends on an edge
 *                   of theirs, so that the mesh stays whole. Points close by are drawn onto the line, along an edge, and all that it runs through are held from then on. (One of the
 *                   sheet's own border, at a mirror or round a funnel, goes along the border alone: else it had a dent)
 *                   name: the line's, the same for every copy of it in the pattern. -> for each triangle added at the end, the number of the one it was a part of
 *   hold(i)         a point that is to stay where it is, however near a cut comes: one of a sewn edge
 *   mend()          a cut that ends at a sewn edge has parted the triangles on its own side of it alone: those beyond are parted at the same points, so that the
 *                   closed body is whole edge for edge. -> as cut has it
 *   done()          the mesh as it is now: { X, N, P, tri, n, weld }
 * A new point lies on an edge, flat between its two ends: the body keeps its shape.
 *
 * weld says which points of the mesh are one point of the surface. Of a new point on a sewn edge the knife knows how far along that edge it is, and so which point of the edge's other
 * copy is the same one. (Where they stand does not say it. The tip of a cusp is so thin that points all round it stand within a millionth of each other, and along the line where a
 * cross-cap passes through itself two sheets lie at one place: until Thu 24 Dec 2026 they were taken for one.)
 */
export function createKnife(mesh) {
  const X = growing(mesh.X, Float64Array), N = growing(mesh.N, Float64Array), P = growing(mesh.P, Float64Array), T = growing(mesh.tri, Uint32Array), held = growing(new Uint8Array(mesh.P.length / 3), Uint8Array);
  const first = mesh.P.length / 3, weld = mesh.weld ?? Int32Array.from({ length: first }, (_, i) => i), { sewn: edges, border } = sewnEdges(mesh.tri, first, weld), edgeAt = new Map(edges.map((e, k) => [pairOf(e.a, e.b), k]));
  /** For each point the sewn edge it was made on, or −1, and how far along it (from the end `from` of it, which is the same point of the surface on its other copy). */
  const born = growing(new Int32Array(first).fill(-1), Int32Array), gone = growing(new Float64Array(first), Float64Array), by = growing(new Int32Array(first), Int32Array), names = new Map(), numberOf = (name) => { if (!names.has(name)) names.set(name, names.size + 1); return names.get(name); };
  /** The sewn edge that both a and b are on, or −1; and how far along it a point of it is. */
  const edgeOver = (a, b) => {
    const p = born.a[a], q = born.a[b];
    if (p >= 0) return q === p || edges[p].a === b || edges[p].b === b ? p : -1;
    return q >= 0 ? (edges[q].a === a || edges[q].b === a ? q : -1) : edgeAt.get(pairOf(a, b)) ?? -1;
  };
  const along = (k, i) => (born.a[i] === k ? gone.a[i] : i === edges[k].from ? 0 : 1);
  /** A new point, t of the way from a to b. */
  const make = (a, b, t, line) => {
    const v = P.n / 3, { p, m, x } = partWay(a, b, t), k = edgeOver(a, b);
    for (let q = 0; q < 3; q++) { P.push(p[q]); N.push(m[q]); X.push(x[q]); }
    held.push(1); by.push(line); born.push(k); gone.push(k < 0 ? 0 : along(k, a) + t * (along(k, b) - along(k, a)));
    return v;
  };
  /**
   * The points made on the sewn edge k beside those on its other copy, both from one end to the other: [[point here or −1, point there or −1, how far along, by which line], …]. On a wide sheet or
   * after some cuts of his a line of the pattern does not come to the two copies at the same place to the last digit: its two points are one all the same.
   */
  function besides(k, on) {
    const here = on[k], there = on[edges[k].mate], out = [], off = (p, q) => { const d = Math.abs(gone.a[p] - gone.a[q]); return d < (by.a[p] === by.a[q] ? SAME : ONE) ? d : Infinity; };
    const nearest = (p, list) => { let best = -1, least = Infinity; list.forEach((q, j) => { const d = off(p, q); if (d < least) { least = d; best = j; } }); return best; };
    let j = 0;
    here.forEach((p, i) => {
      const q = nearest(p, there), pair = q >= j && nearest(there[q], here) === i;
      // (first what is there alone before it)
      for (const to = pair ? q : there.length; j < to && (pair || gone.a[there[j]] < gone.a[p]); j++) { if (!pair && nearest(there[j], here) > i) break; out.push([-1, there[j], gone.a[there[j]], by.a[there[j]]]); }
      out.push([p, pair ? there[j++] : -1, gone.a[p], by.a[p]]);
    });
    for (; j < there.length; j++) out.push([-1, there[j], gone.a[there[j]], by.a[there[j]]]);
    return out;
  }
  /** For each sewn edge the points made on it, from its beginning on. */
  const madeOn = () => { const on = edges.map(() => []); for (let i = first; i < born.n; i++) if (born.a[i] >= 0) on[born.a[i]].push(i); for (const l of on) l.sort((a, b) => gone.a[a] - gone.a[b]); return on; };
  const near2 = (p, q) => { const x = X.a, a = x[3 * p] - x[3 * q], b = x[3 * p + 1] - x[3 * q + 1], c = x[3 * p + 2] - x[3 * q + 2]; return a * a + b * b + c * c; };
  /** The point t of the way from a to b: { p, m, x }, its place, its normal and where it is. */
  const partWay = (a, b, t) => {
    const mix = (A, k) => A[3 * a + k] + t * (A[3 * b + k] - A[3 * a + k]), m = [mix(N.a, 0), mix(N.a, 1), mix(N.a, 2)], l = Math.hypot(m[0], m[1], m[2]) || 1;
    return { p: unitPt([mix(P.a, 0), mix(P.a, 1), mix(P.a, 2)]), m: m.map((v) => v / l), x: [mix(X.a, 0), mix(X.a, 1), mix(X.a, 2)] };
  };
  /** The triangles that the line f = 0 goes through. */
  function crossedBy({ a: F }) {
    const V = T.a, count = T.n / 3, out = [];
    for (let j = 0; j < count; j++) { const x = F[V[3 * j]], y = F[V[3 * j + 1]], z = F[V[3 * j + 2]]; if ((x > 0 || y > 0 || z > 0) && (x < 0 || y < 0 || z < 0)) out.push(j); }
    return out;
  }
  /** Points that the cut passes close by are drawn onto it, along the edge that it crosses the nearest to them. */
  function drawIn(f, which, crossed) {
    const best = new Map();
    for (const j of crossed) {
      if (which && !which(j)) continue;
      const v = [T.a[3 * j], T.a[3 * j + 1], T.a[3 * j + 2]], d = [f.a[v[0]], f.a[v[1]], f.a[v[2]]];
      for (let k = 0; k < 3; k++) {
        const q = (k + 1) % 3;
        if (!(d[k] * d[q] < 0)) continue;
        const t = d[k] / (d[k] - d[q]), [a, b, s] = t < 0.5 ? [v[k], v[q], t] : [v[q], v[k], 1 - t], had = best.get(a);
        if (s < SNUG && !held.a[a] && (!had || s < had.s) && (!border.points.has(a) || border.edges.has(pairOf(a, b)))) best.set(a, { b, s });
      }
    }
    if (!best.size) return;
    const V = T.a, count = T.n / 3, goes = new Uint8Array(P.n / 3), about = [], area = (j) => areaOf(P.a, 3 * V[3 * j], 3 * V[3 * j + 1], 3 * V[3 * j + 2]), put = (a, p) => { for (let k = 0; k < 3; k++) P.a[3 * a + k] = p[k]; };
    for (const [a, { b, s }] of best) { best.set(a, { ...partWay(a, b, s), was: P.a.slice(3 * a, 3 * a + 3) }); goes[a] = 1; }
    for (let j = 0; j < count; j++) if (goes[V[3 * j]] || goes[V[3 * j + 1]] || goes[V[3 * j + 2]]) about.push([j, area(j)]);
    for (const [a, { p }] of best) put(a, p);
    for (let more = true; more;) {
      more = false;
      for (const [j, was] of about) if (was > 0 && area(j) < SPOILT * was) for (let k = 3 * j; k < 3 * j + 3; k++) if (goes[V[k]]) { put(V[k], best.get(V[k]).was); best.delete(V[k]); goes[V[k]] = 0; more = true; }
    }
    for (const [a, { m, x }] of best) { f.a[a] = 0; for (let k = 0; k < 3; k++) { N.a[3 * a + k] = m[k]; X.a[3 * a + k] = x[k]; } }
  }
  const knife = {
    get n() { return P.n / 3; }, get X() { return X.a; }, get N() { return N.a; }, get P() { return P.a; }, get tri() { return T.a; }, get count() { return T.n / 3; },
    pt: (i) => [P.a[3 * i], P.a[3 * i + 1], P.a[3 * i + 2]],
    hold: (i) => { held.a[i] = 1; },
    done() {
      const n = P.n / 3, one = Int32Array.from({ length: n }, (_, i) => (i < first ? weld[i] : i)), on = madeOn();
      edges.forEach(({ mate }, k) => {
        if (mate < k) return;
        for (const [a, b] of besides(k, on)) {
          if (a < 0 || b < 0) continue;
          const [p, q] = a < b ? [a, b] : [b, a];
          one[q] = p;
          for (let c = 0; c < 3; c++) { X.a[3 * q + c] = X.a[3 * p + c]; N.a[3 * q + c] = N.a[3 * p + c]; }
        }
      });
      return { X: X.done(), N: N.done(), P: P.done(), tri: T.done(), n, weld: one };
    },
    cut(f, which = null, name = '') {
      const line = numberOf(name), crossed = crossedBy(f), made = new Map(), parents = [], aside = [];
      drawIn(f, which, crossed);
      const between = (a, b) => {
        if (a > b) [a, b] = [b, a];
        const key = a * SPAN + b, had = made.get(key);
        if (had !== undefined) return had;
        const v = make(a, b, f.a[a] / (f.a[a] - f.a[b]), line);
        f.push(0);
        made.set(key, v);
        return v;
      };
      /** Lay the polygons, each a list of points round it, in place of the triangle j. */
      const lay = (j, polys) => {
        let first = true;
        for (const q of polys) for (let k = 2; k < q.length; k++) {
          if (first) { T.a[3 * j] = q[0]; T.a[3 * j + 1] = q[k - 1]; T.a[3 * j + 2] = q[k]; first = false; } else { T.push(q[0]); T.push(q[k - 1]); T.push(q[k]); parents.push(j); }
        }
      };
      for (const j of crossed) {
        if (which && !which(j)) { aside.push(j); continue; }
        const a = T.a[3 * j], b = T.a[3 * j + 1], c = T.a[3 * j + 2], x = f.a[a], y = f.a[b], z = f.a[c];
        // (a point drawn onto the line may have taken the triangle off it)
        if (!((x > 0 || y > 0 || z > 0) && (x < 0 || y < 0 || z < 0))) continue;
        const v = [a, b, c], d = [x, y, z];
        lay(j, [1, -1].map((s) => {
          const poly = [];
          for (let k = 0; k < 3; k++) { const q = (k + 1) % 3; if (d[k] * s >= 0) poly.push(v[k]); if (d[k] * d[q] < 0) poly.push(between(v[k], v[q])); }
          // (a quadrangle is parted by its shorter diagonal)
          if (poly.length === 4 && near2(poly[1], poly[3]) < near2(poly[0], poly[2])) poly.push(poly.shift());
          return poly;
        }));
      }
      for (const j of made.size ? aside : []) {
        const v = [T.a[3 * j], T.a[3 * j + 1], T.a[3 * j + 2]], parts = partedAt(v, v.map((a, k) => made.get(pairOf(a, v[(k + 1) % 3])) ?? -1));
        if (parts) lay(j, parts);
      }
      for (let i = 0; i < f.n; i++) if (f.a[i] === 0) held.a[i] = 1;
      return parents;
    },
    mend() {
      const on = madeOn(), parents = [], wanted = new Map();
      // (what the one copy of an edge has and the other lacks: between which two of its points it is to be)
      edges.forEach(({ from, a, b }, k) => {
        let last = from, due = [];
        for (const [here, , t, line] of [...besides(k, on), [from === a ? b : a, -1, 1]]) {
          if (here < 0) { due.push({ t, line }); continue; }
          if (due.length) wanted.set(pairOf(last, here), { k, from: last, due });
          last = here; due = [];
        }
      });
      if (!wanted.size) return parents;
      for (let j = 0, count = T.n / 3; j < count; j++) {
        // (a triangle may have such an edge on more than one side: one after another, each in what is left of it)
        const at = [j];
        for (let more = true; more;) {
          more = false;
          for (const i of at) {
            const side = [0, 1, 2].find((s) => wanted.has(pairOf(T.a[3 * i + s], T.a[3 * i + ((s + 1) % 3)])));
            if (side === undefined) continue;
            const a = T.a[3 * i + side], b = T.a[3 * i + ((side + 1) % 3)], c = T.a[3 * i + ((side + 2) % 3)], key = pairOf(a, b), { k, from, due } = wanted.get(key), round = [from];
            wanted.delete(key);
            const to = from === a ? b : a, u = along(k, from), w = along(k, to);
            let gap = 0;
            // (one after another between the two ends, though the two copies may not agree on that to the last digit)
            due.forEach(({ t, line }, q) => { gap = Math.max(gap + 1e-3, Math.min(1 - 1e-3 * (due.length - q), (t - u) / (w - u))); round.push(make(from, to, gap, line)); });
            round.push(to);
            if (from !== a) round.reverse();
            T.a[3 * i] = c; T.a[3 * i + 1] = round[0]; T.a[3 * i + 2] = round[1];
            for (let q = 2; q < round.length; q++) { at.push(T.n / 3); T.push(c); T.push(round[q - 1]); T.push(round[q]); parents.push(j); }
            more = true;
            break;
          }
        }
      }
      return parents;
    },
    /** A number for each point, to be cut along: made by of(i, P), P the places of all. */
    each(of) { const n = P.n / 3, f = new Float64Array(n), { a } = P; for (let i = 0; i < n; i++) f[i] = of(i, a); return growing(f, Float64Array); },
  };
  return knife;
}

/**
 * The triangle v parted at points on its edges: m[k] the one on the edge from v[k] to the next, or −1. first: the edge whose point the parts are fanned
 * from, where it has one (its longest: the parts are then as well shaped as it was). -> triangles; null where there is none.
 */
export function partedAt(v, m, first = 0) {
  const many = (m[0] >= 0) + (m[1] >= 0) + (m[2] >= 0);
  if (!many) return null;
  // (fanned from a new point, so that no triangle is without a width)
  let k = first;
  while (m[k] < 0) k = (k + 1) % 3;
  const round = [], out = [];
  for (let i = 0; i < 3; i++) { round.push(v[(k + 1 + i) % 3]); if (i < 2 && m[(k + 1 + i) % 3] >= 0) round.push(m[(k + 1 + i) % 3]); }
  for (let i = 1; i < round.length; i++) out.push([m[k], round[i - 1], round[i]]);
  return out;
}

// ---- a sheet with its edges sewn ----------------------------------------------------------------------------------------

/**
 * The edges of a sheet that are sewn to another one, by which of its points are one (weld): sewn, [{ a, b, from, mate }]: from the one of its ends that `gone` is counted from, the same
 * point of the surface on both copies; mate the number of the other copy. An edge that has none is the border of the surface itself, a mirror or the rim of a funnel: border, its edges (pairOf) and
 * its points.
 */
function sewnEdges(tri, n, weld) {
  const open = new Map(), out = [];
  sidesOver(tri, n).forEach((o, at) => {
    if (o >= 0) return;
    const a = tri[at], b = tri[at % 3 === 2 ? at - 2 : at + 1], p = weld[a], q = weld[b];
    if (p === q) return;
    const key = pairOf(p, q), others = open.get(key) || [], edge = { a, b, from: p < q ? a : b, mate: -1 };
    // (it runs the other way than its copy, seen from either side of the sheet; but over a cross-cap)
    const i = Math.max(0, others.findIndex((k) => weld[out[k].a] === q)), k = others.splice(i, 1)[0];
    if (k === undefined) others.push(out.length); else { edge.mate = k; out[k].mate = out.length; }
    open.set(key, others); out.push(edge);
  });
  // (numbered anew without those that have no copy)
  const kept = out.filter((e) => e.mate >= 0), number = new Map(kept.map((e, k) => [e, k])), border = { edges: new Set(), points: new Set() };
  for (const { a, b, mate } of out) if (mate < 0) { border.edges.add(pairOf(a, b)); border.points.add(a).add(b); }
  kept.forEach((e) => { e.mate = out[e.mate]; });
  kept.forEach((e) => { e.mate = number.get(e.mate); });
  return { sewn: kept, border };
}

/** Points that stand nearer to each other than this are one, on a body of size 1: a cushion's come in short numbers, each fold of it by itself. */
const NEARBY = 1.5e-6;
/** The points of a closed body that stand at one place: for each the first of them. */
export function sewn(X, eps = NEARBY) {
  const n = X.length / 3, id = new Int32Array(n), at = new Map(), wide = 8 * eps, name = (a, b, c) => (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
  for (let i = 0; i < n; i++) {
    const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2];
    id[i] = i;
    // (a point within eps of the side of its box is looked for in the next box too)
    const a = Math.floor(x / wide), b = Math.floor(y / wide), c = Math.floor(z / wide), over = (v, k) => (v - k * wide < eps ? -1 : (k + 1) * wide - v < eps ? 1 : 0), da = over(x, a), db = over(y, b), dc = over(z, c);
    let had = -1;
    for (let k = 0; k < 8 && had < 0; k++) {
      if ((k & 1 && !da) || (k & 2 && !db) || (k & 4 && !dc)) continue;
      for (const j of at.get(name(a + (k & 1 ? da : 0), b + (k & 2 ? db : 0), c + (k & 4 ? dc : 0))) || []) if (Math.hypot(x - X[3 * j], y - X[3 * j + 1], z - X[3 * j + 2]) < eps) { had = j; break; }
    }
    if (had >= 0) { id[i] = had; continue; }
    const key = name(a, b, c), list = at.get(key);
    if (list) list.push(i); else at.set(key, [i]);
  }
  return id;
}

/**
 * For each point of a sheet with its edges sewn whether its outside is the outside of the first point that is one with it (1), or that one's inside (−1): over a cross-cap the sheet comes
 * back with its other side out.
 */
function outsides(tri, weld) {
  const { sewn: edges } = sewnEdges(tri, weld.length, weld), out = new Int8Array(weld.length).fill(1), over = (e) => weld[edges[e.mate].a] === weld[e.a], next = new Map(), join = (a, b, s) => { if (!next.has(a)) next.set(a, []); next.get(a).push([b, s]); };
  if (!edges.some(over)) return out;
  for (const e of edges) { const f = edges[e.mate], [a, b, s] = over(e) ? [f.a, f.b, -1] : [f.b, f.a, 1]; join(e.a, a, s); join(e.b, b, s); }
  const seen = new Set();
  for (const v of next.keys()) {
    if (seen.has(weld[v])) continue;
    const todo = [weld[v]];
    seen.add(weld[v]);
    for (const p of todo) for (const [q, s] of next.get(p) ?? []) if (!seen.has(q)) { seen.add(q); out[q] = s * out[p]; todo.push(q); }
  }
  return out;
}
/** The normals of a closed mesh, its sewn points lit as one. way: 1 where its triangles run counter-clockwise seen from outside, −1 where they run the other way. */
export function litAsOne(X, tri, weld, way = 1) {
  const N = new Float64Array(X.length), out = outsides(tri, weld);
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], u = X[c] - X[a], v = X[c + 1] - X[a + 1], w = X[c + 2] - X[a + 2];
    const p = way * (y * w - z * v), q = way * (z * u - x * w), r = way * (x * v - y * u);
    for (let k = 0; k < 3; k++) { const v = tri[j + k], i = 3 * weld[v], s = out[v]; N[i] += s * p; N[i + 1] += s * q; N[i + 2] += s * r; }
  }
  for (let i = 0; i < weld.length; i++) {
    const k = 3 * weld[i], o = 3 * i, l = weld[i] === i ? Math.hypot(N[k], N[k + 1], N[k + 2]) || 1 : 1;
    for (let q = 0; q < 3; q++) N[o + q] = (out[i] * N[k + q]) / l;
  }
  return N;
}

/** Does a closed mesh run counter-clockwise seen from outside (1) or the other way (−1)? By the volume it holds. */
function wayOf(X, tri) {
  let v = 0;
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    v += X[a] * (X[b + 1] * X[c + 2] - X[b + 2] * X[c + 1]) - X[a + 1] * (X[b] * X[c + 2] - X[b + 2] * X[c]) + X[a + 2] * (X[b] * X[c + 1] - X[b + 1] * X[c]);
  }
  return v > 0 ? 1 : -1;
}

// ---- the page's own bodies ----------------------------------------------------------------------------------------------

/** How finely the smooth sheet is cut, as the page's own mesh is (double-mesh.js). */
const ACROSS = 28, ALONG = 44;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where the points of the sheet of oo or ooo lie in the pattern of a model that is cut as the surface opens: as the page's own closed figure has them, at whatever Lengths and Twists. centre: as closedBody has it. */
function placesIn(domain, own, sheet) {
  const { view } = domain, P = new Float64Array(3 * sheet.n);
  for (let i = 0; i < sheet.n; i++) P.set(domain.at(own.place(sheet.U.subarray(3 * i, 3 * i + 3)), sheet.piece[i]), 3 * i);
  return { P, centre: inv(view) };
}
/** oo or ooo: the smooth body with two or three holes. */
function smoothBody(home) {
  const g = home.st.H, family = g === 2 ? DOUBLE : TRIPLE, W = handleWorld(family.key), own = openingSheet(family), shape = handleShape(g), F = inv(own.mouth), band = (U) => apply(F, own.place(U));
  const sheet = handleSheet(W, ACROSS, ALONG, evenEnds(W, ACROSS, shape, band)), X = laySheet(sheet, shape, band, new Float64Array(3 * sheet.n)), laid = (model) => { const domain = (g === 2 ? doubleDomain : tripleDomain)(model); return domain && placesIn(domain, own, sheet); };
  // (it stands as the page's mesh does: half way between its own middle and the middle of the box it fills, in a ball of radius 1)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < X.length; i++) { lo[i % 3] = Math.min(lo[i % 3], X[i]); hi[i % 3] = Math.max(hi[i % 3], X[i]); }
  const c = lo.map((v, k) => (v + hi[k]) / 4);
  let far = 0;
  for (let i = 0; i < X.length; i += 3) far = Math.max(far, Math.hypot(X[i] - c[0], X[i + 1] - c[1], X[i + 2] - c[2]));
  for (let i = 0; i < X.length; i++) X[i] = (X[i] - c[i % 3]) / far;
  return { X, ...laid(home), laid, tri: sheet.tri, size: 1, middle: [0, 0, 0], smooth: true, ...stoodAs(...(g === 3 ? ['triple', -Math.PI / 2] : ['double', 0])) };
}
/** How a printed drawing of the page's stands: as the home eye sees it (gl3-printed.js, standOf; ooo with one hole below two). */
function stoodAs(id, stand) {
  const eye = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)), at = axesOf(qmul(rollQ(-stand), viewOf(HOME_EYE.az + 0.16, HOME_EYE.el + 0.31))), seen = (s) => [dot(s, at.r), dot(s, at.u), dot(s, at.e)];
  return { id, stand, eye: seen(eye.e), up: seen(eye.u) };
}

/** A surface of cone points alone: the page's cushion, its front and its back sewn along the rim. */
function pillowBody(home) {
  const domain = hypPillowDomain(home);
  if (!domain) return null;
  const { X: places } = domain.base.mesh, m = createHypPillowMesh(domain).at(1), P = Float64Array.from(places), tri = Uint32Array.from(m.tri);
  let centre = inv(domain.view);
  // (a tile that lies in the pattern the other way round is told mirrored: then the pattern lies on it by a motion that turns nothing over)
  if (det(centre) < 0) { for (let i = 0; i < P.length; i += 3) P.set(apply(FLIP_Y, P.subarray(i, i + 3)), i); centre = mul(centre, FLIP_Y); }
  if (turnsLeft(P, tri) < 0) for (let j = 0; j < tri.length; j += 3) { const x = tri[j + 1]; tri[j + 1] = tri[j + 2]; tri[j + 2] = x; }
  const body = { X: Float64Array.from(m.pos), P, tri, size: 1, middle: [0, 0, 0], centre, smooth: false, ...stoodAs('hyp-pillow', printedUnfold(home).stand) };
  return { ...body, weld: sewnAsLaid(body, tilesUnder(home, centre)) };
}
/** Do the triangles run counter-clockwise in the pattern (more than 0) or the other way? */
function turnsLeft(P, tri) {
  let sum = 0;
  for (let j = 0; j < tri.length; j += 3) { const [a, b, c] = [0, 1, 2].map((k) => P.subarray(3 * tri[j + k], 3 * tri[j + k] + 3)); sum += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return sum;
}

/** An edge of a painted sheet is no longer than this in the pattern, where halving it twice can see to that (as skin-sheet.js has it). */
const LONGEST = 0.2;

/** The middle of a disc that holds the places, near enough: a step toward the farthest of them, shorter each time. */
function middleOf(P) {
  let c = [0, 0, 1];
  for (let k = 1; k <= 40; k++) {
    let far = -1, most = -Infinity;
    for (let i = 0; i < P.length; i += 3) { const d = c[2] * P[i + 2] - c[0] * P[i] - c[1] * P[i + 1]; if (d > most) { most = d; far = i; } }
    const p = P.subarray(far, far + 3), d = dist(c, p), t = d / (k + 1), a = Math.sinh(d - t), b = Math.sinh(t);
    if (!(d > 1e-9)) break;
    c = unitPt([a * c[0] + b * p[0], a * c[1] + b * p[1], a * c[2] + b * p[2]]);
  }
  return c;
}

/** Any other surface whose figure wears its print: the ball with its tubes, laid out again to the last digit (the page's own mesh keeps its places in short numbers). */
function paintedBody(home) {
  const worn = wornShape(home);
  if (!worn || worn.kappa !== 1 || !worn.sheet.scene.hyp || !worn.sheet.scene.hyp.mesh) return null;
  const { sheet } = worn, prefer = (a, b) => { const f = b.cls === undefined ? null : sheet.featOf(b.cls); return f && a.f !== undefined && f.f === a.f ? 1 : 0; };
  const map = skinMap(sheet.home, sheet.scene, prefer);
  if (!map) return null;
  const sheetOf = createSheet(sheet.scene, sheet.pos);
  sheetOf.cut(map.lines);
  sheetOf.refine((u, leaf) => map.place(u, leaf), dist, LONGEST);
  const cut = sheetOf.done(), n = cut.piece.length, P = new Float64Array(3 * n), tri = Uint32Array.from(cut.tri);
  for (let i = 0; i < n; i++) P.set(map.place(cut.U[i], cut.piece[i]), 3 * i);
  // counter-clockwise in the pattern
  if (turnsLeft(P, tri) < 0) for (let j = 0; j < tri.length; j += 3) { const x = tri[j + 1]; tri[j + 1] = tri[j + 2]; tri[j + 2] = x; }
  const eye = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)), about = toOrigin(middleOf(P));
  const body = { X: Float64Array.from(cut.pos), P, tri, size: sheet.radius, middle: sheet.centre.slice(), centre: inv(about), smooth: false, eye: eye.e, up: eye.u }, tiles = tilesUnder(home, body.centre);
  // (the points of one piece of the sheet and one pair of pants were laid with one motion)
  const part = Array.from(cut.piece, (piece, i) => piece * 1024 + map.patchOf(cut.U.length === n ? cut.U[i] : cut.U.subarray(3 * i, 3 * i + 3)));
  laidByTiles(P, tiles, about, part, new Map(map.standing ? [...new Set(part)].map((k) => [k, { y: map.patches[k % 1024].y, A: map.standing(k >> 10, k % 1024) }]) : []));
  return { ...body, weld: sewnAsLaid(body, tiles) };
}

const bodies = new Map();
/** The closed figure of the model's surface as it opens; null where its figure has no places in a hyperbolic pattern. */
export function closedBody(model) {
  if (!model || model.kind !== 'H' || !model.st || model.st.elementary) return null;
  const key = sigToken(model);
  if (bodies.has(key)) return bodies.get(key);
  const home = makeModel(sigOf(model)), { st } = home;
  let body = null;
  try { body = (st.H === 2 || st.H === 3) && st.pants.length === 2 * (st.H - 1) ? smoothBody(home) : pillowBody(home) ?? paintedBody(home); } catch { body = null; }
  if (body) {
    const weld = body.weld ?? sewn(body.X, NEARBY);
    body = { ...body, home, n: body.X.length / 3, weld, sheet: { X: body.X, tri: body.tri, weld }, N: litAsOne(body.X, body.tri, weld, wayOf(body.X, body.tri)) };
  }
  bodies.set(key, body);
  // (a few surfaces are kept: he goes to and fro between them)
  if (bodies.size > 6) bodies.delete(bodies.keys().next().value);
  return body;
}
