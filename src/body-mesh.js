// body-mesh.js — the closed body of a surface as one mesh whose points know their places in the pattern, and the knife that cuts such a mesh finer.
//
// The page has a closed figure for a surface as it opens: the smooth bodies with two and with three holes (handle-shape.js), the cushion of the
// surfaces that have cone points alone (hyp-pillow-domain.js), and for the others the ball with its tubes (skin-sheet.js). Each is one sheet laid over the whole surface with its edges sewn: a point of a sewn edge is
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
//        weld     for each point the first that stands where it does (sewn); home: the model of the surface as it opens
//        id, stand  which of the page's printed drawings it is (printed-shapes.js), and how that one is turned in the picture (printed-unfold.js); none for the ball with its tubes
//   createKnife({ X, N, P, tri }) -> { n, count, X, N, P, tri, pt(i), each(of), cut(f, which, how), hold(i), mend(eps), done() }     the mesh, to be cut finer: see below
//   partedAt(v, m, first) -> triangles     a triangle parted at points on its edges
//   sewn(X, eps)       -> for each point the first one that stands where it does; epsOf(body): how near that is
//   sidesOver(tri, n, id) -> for each side of a triangle the side of the other triangle there
//   litAsOne(X, tri, weld, way) -> the normals of a closed mesh, sewn points lit as one

import { DOUBLE, doubleDomain } from './double-domain.js';
import { TRIPLE, tripleDomain } from './triple-domain.js';
import { openingSheet } from './handle-domain.js';
import { handleWorld } from './unfold-handle-cell.js';
import { evenEnds, handleSheet, laySheet } from './handle-sheet.js';
import { handleShape } from './handle-shape.js';
import { createHypPillowMesh, drawsHypPillow, hypPillowDomain } from './hyp-pillow-domain.js';
import { apply, det, dist, FLIP_Y, inv, mdot, mul, toOrigin, unitPt } from './hyp.js';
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

/**
 * The mesh under the knife.
 *   cut(f, which, how)   cuts the triangles along f = 0: f gives a number for each point (each(of) makes it), and is given 0 for each new one; `which` says of a
 *                   triangle, by its number, whether the cut goes through it (all, if it is left out). Its neighbours are parted where the cut ends on an edge
 *                   of theirs, so that the mesh stays whole. -> for each triangle added at the end, the number of the one it was a part of
 *                   how: 'exact' the cut is where f is 0, and points close by are drawn onto it, along an edge: the points it runs through are held
 *                   from then on; 'loose' it goes through the points close by as they are
 *   hold(i)         a point that is to stay where it is, however near a cut comes: one of a sewn edge
 *   mend(eps)       a cut that ends at a sewn edge has parted the triangles on its own side of it alone: those beyond are parted at the same points, so that the
 *                   closed body is whole edge for edge. -> as cut has it
 * A new point lies on an edge, flat between its two ends: the body keeps its shape.
 */
export function createKnife(mesh) {
  const X = growing(mesh.X, Float64Array), N = growing(mesh.N, Float64Array), P = growing(mesh.P, Float64Array), T = growing(mesh.tri, Uint32Array), held = growing(new Uint8Array(mesh.P.length / 3), Uint8Array);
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
  /** Points that the cut passes close by are taken to be on it. */
  function drawIn(f, which, how, crossed) {
    const best = new Map();
    for (const j of crossed) {
      if (which && !which(j)) continue;
      const v = [T.a[3 * j], T.a[3 * j + 1], T.a[3 * j + 2]], d = [f.a[v[0]], f.a[v[1]], f.a[v[2]]];
      for (let k = 0; k < 3; k++) {
        const q = (k + 1) % 3;
        if (!(d[k] * d[q] < 0)) continue;
        const t = d[k] / (d[k] - d[q]), [a, b, s] = t < 0.5 ? [v[k], v[q], t] : [v[q], v[k], 1 - t], had = best.get(a);
        if (s < SNUG && !held.a[a] && (!had || s < had.s)) best.set(a, { b, s });
      }
    }
    const moved = how === 'loose' ? [] : [...best].map(([a, { b, s }]) => [a, partWay(a, b, s)]);
    for (const [a, { p, m, x }] of moved) for (let k = 0; k < 3; k++) { P.a[3 * a + k] = p[k]; N.a[3 * a + k] = m[k]; X.a[3 * a + k] = x[k]; }
    for (const a of best.keys()) f.a[a] = 0;
  }
  const knife = {
    get n() { return P.n / 3; }, get X() { return X.a; }, get N() { return N.a; }, get P() { return P.a; }, get tri() { return T.a; }, get count() { return T.n / 3; },
    pt: (i) => [P.a[3 * i], P.a[3 * i + 1], P.a[3 * i + 2]],
    hold: (i) => { held.a[i] = 1; },
    done: () => ({ X: X.done(), N: N.done(), P: P.done(), tri: T.done(), n: P.n / 3 }),
    cut(f, which = null, how = 'exact') {
      const crossed = crossedBy(f), made = new Map(), parents = [], aside = [], count = T.n / 3, exact = how === 'exact';
      drawIn(f, which, how, crossed);
      const between = (a, b) => {
        if (a > b) [a, b] = [b, a];
        const key = a * 4194304 + b, had = made.get(key);
        if (had !== undefined) return had;
        const v = P.n / 3, { p, m, x } = partWay(a, b, f.a[a] / (f.a[a] - f.a[b]));
        for (let k = 0; k < 3; k++) { P.push(p[k]); N.push(m[k]); X.push(x[k]); }
        f.push(0); held.push(exact ? 1 : held.a[a] & held.a[b]);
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
        const v = [T.a[3 * j], T.a[3 * j + 1], T.a[3 * j + 2]], parts = partedAt(v, v.map((a, k) => { const b = v[(k + 1) % 3]; return made.get(a < b ? a * 4194304 + b : b * 4194304 + a) ?? -1; }));
        if (parts) lay(j, parts);
      }
      if (exact) for (let i = 0; i < f.n; i++) if (f.a[i] === 0) held.a[i] = 1;
      return parents;
    },
    mend(eps) {
      const parents = [], next = (at) => (at % 3 === 2 ? at - 2 : at + 1);
      for (let pass = 0; pass < 9; pass++) {
        // the edges of the sheet, with a triangle on one side alone; and of those the ones that are not met from their other side
        const edge = [], left = new Map();
        sidesOver(T.a.subarray(0, T.n), P.n / 3).forEach((o, at) => { if (o < 0) edge.push(at); });
        const own = [...new Set(edge.flatMap((at) => [T.a[at], T.a[next(at)]]))], first = sewn(Float64Array.from(own.flatMap((v) => [X.a[3 * v], X.a[3 * v + 1], X.a[3 * v + 2]])), eps), id = new Map(own.map((v, i) => [v, first[i]]));
        for (const at of edge) { const a = id.get(T.a[at]), b = id.get(T.a[next(at)]), key = a < b ? a * 4194304 + b : b * 4194304 + a; if (!left.delete(key)) left.set(key, at); }
        if (!left.size) break;
        const ends = [...new Set([...left.values()].flatMap((at) => [id.get(T.a[at]), id.get(T.a[next(at)])]))].map((i) => own[i]), done = new Set();
        for (const at of left.values()) {
          const j = (at - (at % 3)) / 3, a = T.a[at], b = T.a[next(at)], c = T.a[next(next(at))], x = X.a, on = [];
          if (done.has(j)) continue;
          const u = [0, 1, 2].map((k) => x[3 * b + k] - x[3 * a + k]), long = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
          for (const v of ends) {
            if (id.get(v) === id.get(a) || id.get(v) === id.get(b)) continue;
            const w = [0, 1, 2].map((k) => x[3 * v + k] - x[3 * a + k]), t = (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / long;
            if (t > 0 && t < 1 && Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]) < 2 * eps) on.push({ v, t });
          }
          if (!on.length) continue;
          done.add(j);
          let from = a;
          on.sort((p, q) => p.t - q.t).forEach(({ v, t }, i) => {
            const to = P.n / 3, { p } = partWay(a, b, t);
            for (let k = 0; k < 3; k++) { P.push(p[k]); N.push(N.a[3 * v + k]); X.push(X.a[3 * v + k]); }
            held.push(1);
            if (i === 0) { T.a[3 * j] = c; T.a[3 * j + 1] = from; T.a[3 * j + 2] = to; } else { T.push(c); T.push(from); T.push(to); parents.push(j); }
            from = to;
          });
          T.push(c); T.push(from); T.push(b); parents.push(j);
        }
        if (!done.size) break;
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

/** Nearer than this two points of a body are one. (A painted figure's points come in short numbers, and the two of a sewn edge may be 4e-7 of its size apart.) */
export const epsOf = ({ smooth, size }) => (smooth ? 2e-7 : 1.5e-6) * size;

/**
 * For each side of a triangle, by 3j + k from its corner k to the next, the side of the other triangle there, or −1 where there is none. n: how many points there are;
 * id: the number each goes by, if two of them can be one. (A splinter two of whose corners are one point has no sides.)
 */
export function sidesOver(tri, n, id = null) {
  const over = new Int32Array(tri.length).fill(-1), first = new Int32Array(n).fill(-1), next = new Int32Array(tri.length), name = (i) => (id ? id[tri[i]] : tri[i]), end = (i) => name(i % 3 === 2 ? i - 2 : i + 1);
  for (let i = 0; i < tri.length; i++) {
    const a = name(i), b = end(i), c = name(i - (i % 3) + ((i + 2) % 3));
    if (a === b || b === c || c === a) continue;
    // (the sides that begin at a point stand in a row; the one beyond runs the other way, but over the sewn edge of a cross-cap)
    let o = first[b];
    while (o >= 0 && !(over[o] < 0 && end(o) === a)) o = next[o];
    if (o < 0) for (o = first[a]; o >= 0 && !(over[o] < 0 && end(o) === b); ) o = next[o];
    if (o >= 0) { over[i] = o; over[o] = i; } else { next[i] = first[a]; first[a] = i; }
  }
  return over;
}

/** Points that are one on the closed body: for each the first of them. */
export function sewn(X, eps = 2e-7) {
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

/** The normals of a closed mesh, its sewn points lit as one. way: 1 where its triangles run counter-clockwise seen from outside, −1 where they run the other way. */
export function litAsOne(X, tri, weld, way = 1) {
  const N = new Float64Array(X.length);
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], u = X[c] - X[a], v = X[c + 1] - X[a + 1], w = X[c + 2] - X[a + 2];
    const p = way * (y * w - z * v), q = way * (z * u - x * w), r = way * (x * v - y * u);
    for (let k = 0; k < 3; k++) { const i = 3 * weld[tri[j + k]]; N[i] += p; N[i + 1] += q; N[i + 2] += r; }
  }
  for (let i = 0; i < weld.length; i++) {
    const k = 3 * weld[i], o = 3 * i, l = weld[i] === i ? Math.hypot(N[k], N[k + 1], N[k + 2]) || 1 : 1;
    N[o] = N[k] / l; N[o + 1] = N[k + 1] / l; N[o + 2] = N[k + 2] / l;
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

/** oo or ooo: the smooth body with two or three holes. */
function smoothBody(home) {
  const g = home.st.H, family = g === 2 ? DOUBLE : TRIPLE, domain = (g === 2 ? doubleDomain : tripleDomain)(home), W = handleWorld(family.key), own = openingSheet(family), shape = handleShape(g), F = inv(own.mouth), band = (U) => apply(F, own.place(U));
  const sheet = handleSheet(W, ACROSS, ALONG, evenEnds(W, ACROSS, shape, band)), X = laySheet(sheet, shape, band, new Float64Array(3 * sheet.n)), P = Float64Array.from(domain.places(sheet));
  // (it stands as the page's mesh does: half way between its own middle and the middle of the box it fills, in a ball of radius 1)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < X.length; i++) { lo[i % 3] = Math.min(lo[i % 3], X[i]); hi[i % 3] = Math.max(hi[i % 3], X[i]); }
  const c = lo.map((v, k) => (v + hi[k]) / 4);
  let far = 0;
  for (let i = 0; i < X.length; i += 3) far = Math.max(far, Math.hypot(X[i] - c[0], X[i + 1] - c[1], X[i + 2] - c[2]));
  for (let i = 0; i < X.length; i++) X[i] = (X[i] - c[i % 3]) / far;
  return { X, P, tri: sheet.tri, size: 1, middle: [0, 0, 0], centre: inv(domain.view), smooth: true, ...stoodAs(...(g === 3 ? ['triple', -Math.PI / 2] : ['double', 0])) };
}
/** How a printed drawing of the page's stands: as the home eye sees it (gl3-printed.js, standOf; ooo with one hole below two). */
function stoodAs(id, stand) {
  const eye = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)), at = axesOf(qmul(rollQ(-stand), viewOf(HOME_EYE.az + 0.16, HOME_EYE.el + 0.31))), seen = (s) => [dot(s, at.r), dot(s, at.u), dot(s, at.e)];
  return { id, stand, eye: seen(eye.e), up: seen(eye.u) };
}

/** A surface of cone points alone: the page's cushion, its front and its back sewn along the rim. */
function pillowBody(home) {
  const domain = hypPillowDomain(home), { X: places } = domain.base.mesh, m = createHypPillowMesh(domain).at(1), P = Float64Array.from(places), tri = Uint32Array.from(m.tri);
  let centre = inv(domain.view);
  // (a tile that lies in the pattern the other way round is told mirrored: then the pattern lies on it by a motion that turns nothing over)
  if (det(centre) < 0) { for (let i = 0; i < P.length; i += 3) P.set(apply(FLIP_Y, P.subarray(i, i + 3)), i); centre = mul(centre, FLIP_Y); }
  if (turnsLeft(P, tri) < 0) for (let j = 0; j < tri.length; j += 3) { const x = tri[j + 1]; tri[j + 1] = tri[j + 2]; tri[j + 2] = x; }
  return { X: Float64Array.from(m.pos), P, tri, size: 1, middle: [0, 0, 0], centre, smooth: false, ...stoodAs('hyp-pillow', printedUnfold(home).stand) };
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
  sheetOf.refine(map.place, LONGEST);
  const cut = sheetOf.done(), n = cut.piece.length, P = new Float64Array(3 * n), tri = Uint32Array.from(cut.tri);
  for (let i = 0; i < n; i++) P.set(map.place(cut.U.subarray(3 * i, 3 * i + 3), cut.piece[i]), 3 * i);
  // counter-clockwise in the pattern
  if (turnsLeft(P, tri) < 0) for (let j = 0; j < tri.length; j += 3) { const x = tri[j + 1]; tri[j + 1] = tri[j + 2]; tri[j + 2] = x; }
  const eye = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)), about = toOrigin(middleOf(P));
  for (let i = 0; i < P.length; i += 3) P.set(unitPt(apply(about, P.subarray(i, i + 3))), i);
  return { X: Float64Array.from(cut.pos), P, tri, size: sheet.radius, middle: sheet.centre.slice(), centre: inv(about), smooth: false, eye: eye.e, up: eye.u };
}

const bodies = new Map();
/** The closed figure of the model's surface as it opens; null where its figure has no places in a hyperbolic pattern. */
export function closedBody(model) {
  if (!model || model.kind !== 'H' || !model.st || model.st.elementary) return null;
  const key = sigToken(model);
  if (bodies.has(key)) return bodies.get(key);
  const home = makeModel(sigOf(model)), { st } = home;
  let body = null;
  try { body = (st.H === 2 || st.H === 3) && st.pants.length === 2 * (st.H - 1) ? smoothBody(home) : drawsHypPillow(home) ? pillowBody(home) : paintedBody(home); } catch { body = null; }
  if (body) {
    const weld = sewn(body.X, epsOf(body));
    body = { ...body, home, n: body.X.length / 3, weld, N: litAsOne(body.X, body.tri, weld, wayOf(body.X, body.tri)) };
  }
  bodies.set(key, body);
  // (a few surfaces are kept: he goes to and fro between them)
  if (bodies.size > 6) bodies.delete(bodies.keys().next().value);
  return body;
}
