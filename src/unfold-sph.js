// unfold-sph.js — Unfold for spherical surfaces: a kaleidoscope's cell of the sphere doubled along some of its sides, opened on a globe. Pure: no DOM, no WebGL.
//
// His note, Thu 10 Dec 2026: "Try to implement unfolding functionality for some other shapes in the catalog."
//
// It is unfold-hyp.js with the sphere's sines for the hyperbolic ones. The surface is two copies of a cell T of a
// kaleidoscope on the sphere (a triangle, or a lune between two meridians), front and back, joined along the GLUED
// sides of T and open along the others, which are its mirrors:
//     every side glued         a sphere with cone points        532  432  332  22n   nn
//     no side glued            the kaleidoscope's own cell      ∗532 ∗432 ∗332 ∗22n  ∗nn  ∗
//     two sides of a triangle  a cone point inside a mirror     3∗2  2∗n  n∗
// The group G: the words of the kaleidoscope's reflections with an even number of glued letters. The tile is the
// Dirichlet cell of T's middle under G: T, and a flap across each glued side. The flaps turn about those sides by
// rotations of the 3-sphere, and what is drawn is its stereographic picture from a point off the paper, in which the
// paper stays a round sphere: a flap rides on the spheres through its hinge's great circle, outward, toward the eye,
// and comes down on T. The copies of the tile are made as The Folding makes them: a turn about a cone point, a hair
// over the paper; a mirror's copy turned over under it, through the inside of the globe.
//
// The coordinates are The Folding's: the tile's middle at the origin, the paper tangent to the plane z = 0 there,
// +z toward the eye. So the globe is the unit sphere about (0, 0, −1).
//
//   sphUnfoldKey(sig)        the key of a signature (model.js, sigOf), its numbers in the page's own order (so the
//                            cell's corners go the way round the figure's do), or null: 's:5.3.2', 's:*5.3.2', 's:3*2', 's:*'
//   canUnfoldSph(key)        is it one of these
//   buildUnfoldSph(key)      the scene, shaped as unfold-hyp.js shapes its own, with its doors in scene.hyp.own
//   sphWorld(key)            the geometry alone, for tests: the cell, the group, the tile, its pieces, the fold

import { hingeSchedule } from './vendor/folding/folds/hinge.js';
import { SHAPE } from './vendor/folding/hyperbolic/print.js';
import { TIMING, START_S } from './vendor/folding/hyperbolic/tiling.js';
import { classColor, hexToRgb, CREASE_COLOR } from './vendor/folding/palette.js';
import { fanOf, ringsFor, along } from './vendor/folding/fan.js';
import { projectiveWorld, placeProjective, MERIDIAN_CUT } from './unfold-projective.js';
import {
  clamp01, smooth, frameOf, PRINT_SIZE, UNFOLD_WIDTHS, CREASE_GONE, EYE_STEPS,
  initHypScene, pushBaseEdges, smoothEyeWay, evalEyeFrame, bakeDiscs,
} from './unfold-handle.js';

/**
 * orderMost: the highest order of a point. plump: the pillow's height in inradii of T (fold.js PLUMP). seconds: the
 * fold's length. copyStep, edgeStep: the longest chord of a copy's mesh, of a line's (radians): the outline of the globe
 * of copies lies under the round one by copyStep²/8 of its radius, half a pixel of his iPad's. lineShare: a line of
 * the tile that folds takes no longer step than this share of the tile's size (at the start it lies on the page's
 * ball, however small the tile is on the globe). hullStep: the longest chord between the points a copy is framed by.
 * room, sigmaMost, headMost: the comma lies within `room` inradii of T's middle, its head no larger than `sigmaMost`
 * inradii, nor than headMost (radians). over: how high a copy that turns rides over the paper, in tile sizes
 * (tiling.js OVER). domeComma: how far from its middle half the sphere has its comma (radians): the page shows that
 * tile as a dome from the side, its middle on top and out of sight.
 */
export const SPH = Object.freeze({ orderMost: 60, plump: 0.56, seconds: 6, copyStep: 0.09, edgeStep: 0.035, lineShare: 1 / 80, hullStep: 0.22, room: 0.8, sigmaMost: 0.42, headMost: 0.3, over: 0.012, overStep: 0.22, domeComma: 0.95 });

// ---- vectors and turns -----------------------------------------------------------------------------------------------
const PI = Math.PI, EPS = 1e-10;
const CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb('#8a8a93');
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const angle = (a, b) => { const c = cross(a, b); return Math.atan2(Math.hypot(c[0], c[1], c[2]), dot(a, b)); };
const mix = (a, b, t) => unit([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
const ident3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
function mul3(A, B) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j];
  return o;
}
function app3(A, p, out = [0, 0, 0]) {
  const x = p[0], y = p[1], z = p[2];
  out[0] = A[0] * x + A[1] * y + A[2] * z; out[1] = A[3] * x + A[4] * y + A[5] * z; out[2] = A[6] * x + A[7] * y + A[8] * z;
  return out;
}
const tr3 = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const det3 = (A) => A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
/** The reflection in the great circle with the unit normal n. */
const refl3 = (n) => [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[2], -2 * n[1] * n[0], 1 - 2 * n[1] * n[1], -2 * n[1] * n[2], -2 * n[2] * n[0], -2 * n[2] * n[1], 1 - 2 * n[2] * n[2]];
/** The turn by t about the unit axis a, right-handed. */
export function rot3(a, t) {
  const c = Math.cos(t), s = Math.sin(t), k = 1 - c, x = a[0], y = a[1], z = a[2];
  return [c + k * x * x, k * x * y - s * z, k * x * z + s * y, k * y * x + s * z, c + k * y * y, k * y * z - s * x, k * z * x - s * y, k * z * y + s * x, c + k * z * z];
}
/** The turn that brings the unit vector p to the pole (0, 0, 1) the short way. */
function toPole(p) {
  const l = Math.hypot(p[0], p[1]);                         // (p × z = (p1, −p0, 0))
  return l < 1e-12 ? (p[2] > 0 ? ident3() : [1, 0, 0, 0, -1, 0, 0, 0, -1]) : rot3([p[1] / l, -p[0] / l, 0], Math.atan2(l, p[2]));
}
/**
 * What kind of isometry of the sphere M is, with what a motion from the identity to it needs:
 *   { kind: 'identity' }
 *   { kind: 'rotation', axis, angle }            angle in (0, π]: M = rot3(axis, angle)
 *   { kind: 'reflection', normal }               M = refl3(normal)
 *   { kind: 'rotoreflection', normal, twist }    M = refl3(normal) · rot3(normal, twist), twist in [−π, 0)
 */
export function motionOf(M) {
  if (det3(M) > 0) {
    const ax = [M[7] - M[5], M[2] - M[6], M[3] - M[1]], l = Math.hypot(ax[0], ax[1], ax[2]), tr = M[0] + M[4] + M[8];
    if (l > 1e-9) return { kind: 'rotation', axis: [ax[0] / l, ax[1] / l, ax[2] / l], angle: Math.atan2(l, tr - 1) };
    if (tr > 2.9) return { kind: 'identity' };
    // a half-turn: M + I = 2 a aᵀ, and its longest column is along the axis
    let best = null, bl = -1;
    for (let j = 0; j < 3; j++) {
      const c = [M[j] + (j === 0 ? 1 : 0), M[3 + j] + (j === 1 ? 1 : 0), M[6 + j] + (j === 2 ? 1 : 0)], q = Math.hypot(c[0], c[1], c[2]);
      if (q > bl) { bl = q; best = c; }
    }
    return { kind: 'rotation', axis: unit(best), angle: PI };
  }
  // turned over: −M is the turn by b about n, and M the mirror across n's plane after a turn by b − π about n
  const r = motionOf(M.map((x) => -x));
  if (r.kind === 'identity') return { kind: 'rotoreflection', normal: [0, 0, 1], twist: -PI };
  const twist = r.angle - PI;
  return Math.abs(twist) < 1e-9 ? { kind: 'reflection', normal: r.axis } : { kind: 'rotoreflection', normal: r.axis, twist };
}

// ---- the kaleidoscope's cell -----------------------------------------------------------------------------------------
// K = { k, normals (unit, into the cell), verts (vertex i between the sides i − 1 and i; side i runs from vertex i to
// vertex i + 1, counter-clockwise seen from outside), orders (the angle at vertex i is π / orders[i]), inradius,
// poly: the cell as a polygon of arcs shorter than a half circle }. Its middle is the pole (0, 0, 1).

/** The triangle with the angles π/a, π/b, π/c, its incentre at the pole. */
function triangleCell(a, b, c) {
  const A = PI / a, B = PI / b, C = PI / c;
  const side = (X, Y, Z) => Math.acos(Math.max(-1, Math.min(1, (Math.cos(X) + Math.cos(Y) * Math.cos(Z)) / (Math.sin(Y) * Math.sin(Z)))));
  const sc = side(C, A, B), sb = side(B, A, C);              // the sides opposite the vertices 2 and 1: from vertex 0 to 1 and to 2
  let verts = [[0, 0, 1], [Math.sin(sc), 0, Math.cos(sc)], [Math.sin(sb) * Math.cos(A), Math.sin(sb) * Math.sin(A), Math.cos(sb)]];
  let normals = verts.map((v, i) => unit(cross(v, verts[(i + 1) % 3])));
  // the incentre: equally far from the three sides
  const s = [0, 0, 0];
  for (let i = 0; i < 3; i++) { const q = cross(normals[(i + 1) % 3], normals[(i + 2) % 3]); s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; }
  const I = unit(dot(s, normals[0]) > 0 ? s : [-s[0], -s[1], -s[2]]), R = toPole(I);
  verts = verts.map((v) => app3(R, v)); normals = normals.map((n) => app3(R, n));
  return { k: 3, normals, verts, orders: [a, b, c], inradius: Math.asin(normals[0][2]), poly: verts.map((p, i) => ({ p, tag: { side: i } })) };
}
/**
 * The lune between two meridians at the angle π/n, from the pole (0, −1, 0) to (0, 1, 0), its middle at (0, 0, 1).
 * n = 1: half the sphere, its two sides the two halves of one circle (the bare mirror ∗).
 */
function luneCell(n) {
  const f = PI / (2 * n), c = Math.cos(f), s = Math.sin(f), v0 = [0, -1, 0], v1 = [0, 1, 0];
  // side 0 goes up on the right (x > 0), side 1 comes down on the left
  return {
    k: 2, normals: [[-c, 0, s], [c, 0, s]], verts: [v0, v1], orders: [n, n], inradius: f,
    poly: [{ p: v0, tag: { side: 0 } }, { p: [s, 0, c], tag: { side: 0 } }, { p: v1, tag: { side: 1 } }, { p: [-s, 0, c], tag: { side: 1 } }],
  };
}

// ---- the key ---------------------------------------------------------------------------------------------------------
const KEY = /^s:((?:\d+(?:\.\d+)*)?)(?:\*((?:\d+(?:\.\d+)*)?))?$/;
const listOf = (s) => (s ? s.split('.').map(Number) : []);
function partsOf(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  return m ? { cones: listOf(m[1]), corners: m[2] === undefined ? null : listOf(m[2]) } : null;
}
const defs = new Map();
/** The definition of a key: { id, cell: ['triangle', a, b, c] | ['lune', n], glued, shape }, or null. */
function defOf(key) {
  if (defs.has(key)) return defs.get(key);
  const cap = /^s:([1-9]\d*)?x$/.exec(key);
  if (cap) {
    const n = cap[1] ? Number(cap[1]) : 1;
    if (n > SPH.orderMost || cap[1] === '1') return null;
    const def = { id: key, cross: n, shape: 'cross-cap' };
    defs.set(key, def);
    return def;
  }
  const parts = partsOf(key);
  let def = null;
  if (parts) {
    const { cones, corners } = parts, ok = (l) => l.every((m) => Number.isInteger(m) && m >= 2 && m <= SPH.orderMost);
    const round3 = (l) => l.length === 3 && l.reduce((s, m) => s + 1 / m, 0) > 1 + 1e-9;
    if (ok(cones) && (corners === null || ok(corners))) {
      if (corners === null) {
        if (round3(cones)) def = { cell: ['triangle', ...cones], glued: [1, 1, 1], shape: 'triangular pillow' };
        else if (cones.length === 2 && cones[0] === cones[1]) def = { cell: ['lune', cones[0]], glued: [1, 1], shape: 'spindle' };
      } else if (!cones.length) {
        if (round3(corners)) def = { cell: ['triangle', ...corners], glued: [0, 0, 0], shape: 'triangle' };
        else if (corners.length === 2 && corners[0] === corners[1]) def = { cell: ['lune', corners[0]], glued: [0, 0], shape: 'lune' };
        else if (!corners.length) def = { cell: ['lune', 1], glued: [0, 0], shape: 'half sphere', commaAt: SPH.domeComma };
      } else if (cones.length === 1 && corners.length <= 1) {
        // a cone point inside a mirror: the cone at vertex 0, the sides at it glued, the side across it the mirror
        const tri = [cones[0], 2, 2 * (corners.length ? corners[0] : 1)];
        if (round3(tri) && tri[2] <= SPH.orderMost) def = { cell: ['triangle', ...tri], glued: [1, 0, 1], shape: 'cone pouch' };
      }
    }
  }
  if (def) def.id = key;
  defs.set(key, def);
  return def;
}
/**
 * The key of a doubled cell or a projective disc. The bare sphere has no key.
 */
export function sphUnfoldKey(sig) {
  if (!sig || sig.bad || sig.trivial || sig.handles || sig.funnels || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  const whole = (list) => Array.isArray(list) && list.every((x) => Number.isInteger(x) && x >= 2);
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!whole(orders) || mirrors.length > 1 || (mirrors.length && !whole(mirrors[0]))) return null;
  // (the points in the page's own order: its figure's spikes and corners stand in it, and the cell's go the same way round)
  if (sig.cross && (sig.cross !== 1 || orders.length > 1 || mirrors.length)) return null;
  const key = 's:' + orders.join('.') + (mirrors.length ? '*' + mirrors[0].join('.') : sig.cross ? 'x' : '');
  return defOf(key) ? key : null;
}
export const canUnfoldSph = (key) => typeof key === 'string' && key.charCodeAt(0) === 115 && key.charCodeAt(1) === 58 && !!defOf(key) && !!sphWorld(key);

// ---- polygons of the sphere ------------------------------------------------------------------------------------------
// A convex polygon: its corners in order, counter-clockwise seen from outside, each { p, tag }: tag is of the edge
// that leaves the corner. Every edge is an arc of a great circle shorter than a half circle.

/** A half of the sphere, { x · m >= 0 }, as a polygon of four arcs. */
function hemisphere(m, tag) {
  const e1 = unit(cross(m, Math.abs(m[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross(m, e1);
  return [e1, e2, [-e1[0], -e1[1], -e1[2]], [-e2[0], -e2[1], -e2[2]]].map((p) => ({ p, tag }));
}
/** The polygon cut by the half-space { x · m >= 0 }: the edge along the cut takes `tag`. */
function clip(poly, m, tag) {
  const n = poly.length, d = poly.map((v) => dot(v.p, m));
  // (every corner on the cut: the polygon is half the sphere, this half or the other: its corners go counter-clockwise about its own)
  if (d.every((x) => Math.abs(x) <= EPS)) return dot(cross(poly[0].p, poly[1].p), m) > 0 ? poly : [];
  if (d.every((x) => x >= -EPS)) return poly;
  if (d.every((x) => x <= EPS)) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = poly[i].p, b = poly[j].p;
    if (d[i] >= -EPS) {
      // kept; where the cut begins at it, the edge that leaves it runs along the cut
      out.push({ p: a, tag: d[i] <= EPS && d[j] < -EPS ? tag : poly[i].tag });
      if (d[i] > EPS && d[j] < -EPS) out.push({ p: unit([a[0] * -d[j] + b[0] * d[i], a[1] * -d[j] + b[1] * d[i], a[2] * -d[j] + b[2] * d[i]]), tag });
    } else if (d[j] > EPS) out.push({ p: unit([a[0] * d[j] - b[0] * d[i], a[1] * d[j] - b[1] * d[i], a[2] * d[j] - b[2] * d[i]]), tag: poly[i].tag });
  }
  // (two corners in one place: the one the edge leaves from stays)
  const kept = out.filter((v, i) => { const w = out[(i + 1) % out.length].p; return Math.hypot(v.p[0] - w[0], v.p[1] - w[1], v.p[2] - w[2]) > 1e-9; });
  // The edge along the cut is an arc of the circle x · m = 0 that leaves its corner a toward m × a. Two half-spheres
  // meet in a lune, whose edges are half circles: its two ends do not say which half. So the edge is given corners
  // no more than a quarter turn apart, and every arc of every polygon stays well short of a half circle.
  const res = [];
  for (let i = 0; i < kept.length; i++) {
    const v = kept[i], a = v.p;
    res.push(v);
    if (v.tag !== tag) continue;
    const b = kept[(i + 1) % kept.length].p;
    let th = Math.atan2(dot(m, cross(a, b)), dot(a, b));
    if (th < -1) th += 2 * PI;                               // (a half circle, read as −π)
    if (!(th > PI / 2 + 1e-6)) continue;
    const k = Math.ceil(th / (PI / 2) - 1e-9), t = cross(m, a);
    for (let j = 1; j < k; j++) { const f = (j * th) / k, cf = Math.cos(f), sf = Math.sin(f); res.push({ p: unit([a[0] * cf + t[0] * sf, a[1] * cf + t[1] * sf, a[2] * cf + t[2] * sf]), tag }); }
  }
  return res;
}
/** The area of a convex polygon: the sum of its corners' angles less that of a flat one (so a lune's is twice its angle). */
function areaOf(poly) {
  const n = poly.length;
  if (n < 3) return 0;
  const toward = (v, w) => { const k = dot(v, w); return unit([w[0] - k * v[0], w[1] - k * v[1], w[2] - k * v[2]]); };
  let s = -(n - 2) * PI;
  for (let i = 0; i < n; i++) { const v = poly[i].p; s += angle(toward(v, poly[(i + n - 1) % n].p), toward(v, poly[(i + 1) % n].p)); }
  return s;
}

// ---- the group, the tile, its pieces ---------------------------------------------------------------------------------
/** Every element of the kaleidoscope's group: { M, par (how many glued letters, mod 2), inv }; `at` finds one by its matrix. */
function groupOf(K, glued) {
  const gens = K.normals.map(refl3), key = (M) => M.map((x) => Math.round(x * 1e6)).join(',');
  const els = [{ M: ident3(), par: 0 }], at = new Map([[key(els[0].M), 0]]);
  for (let h = 0; h < els.length; h++) {
    for (let s = 0; s < gens.length; s++) {
      const M = mul3(els[h].M, gens[s]), q = key(M);
      if (at.has(q)) continue;
      if (els.length > 4 * SPH.orderMost) throw new Error('unfold-sph: the group does not close');
      at.set(q, els.length);
      els.push({ M, par: els[h].par ^ (glued[s] ? 1 : 0) });
    }
  }
  els.forEach((e) => { e.inv = at.get(key(tr3(e.M))); });
  return { els, at, key, gens, find: (M) => at.get(key(M)) };
}
/** The Dirichlet cell of the pole under G (the elements of even parity): a polygon whose edges are tagged { rim: g }. */
function tileOf(G) {
  const cons = [];
  G.els.forEach((e, g) => {
    if (!g || e.par) return;
    const m = [-e.M[2], -e.M[5], 1 - e.M[8]], l = Math.hypot(m[0], m[1], m[2]);        // the pole less its image
    if (l < 1e-9) throw new Error('unfold-sph: the middle is a fixed point');
    cons.push({ m: [m[0] / l, m[1] / l, m[2] / l], l, g });
  });
  if (!cons.length) return null;                                                      // (the whole sphere)
  cons.sort((a, b) => a.l - b.l || a.g - b.g);
  let P = hemisphere(cons[0].m, { rim: cons[0].g });
  for (let i = 1; i < cons.length && P.length; i++) P = clip(P, cons[i].m, { rim: cons[i].g });
  return P;
}
/**
 * The tile cut by the kaleidoscope's lines: [{ index, cell, M, Minv, poly, parent, hinge, side, depth }], T first.
 * A piece hangs on its parent by the side they share; `hinge` is that great circle's normal, toward the piece.
 */
function piecesOf(K, G, P) {
  const out = [], of = new Map();
  G.els.forEach((e, h) => {
    let poly = P;
    for (let s = 0; s < K.k && poly.length; s++) poly = clip(poly, app3(e.M, K.normals[s]), { side: s });
    if (poly.length >= 3 && areaOf(poly) > 1e-7) { of.set(h, out.length); out.push({ index: out.length, cell: h, M: e.M, Minv: tr3(e.M), poly, parent: -1, hinge: null, side: -1, depth: 0 }); }
  });
  if (of.get(0) !== 0) throw new Error('unfold-sph: the cell is not in its tile');
  const seen = new Set([0]);
  for (let q = [0], i = 0; i < q.length; i++) {
    const pc = out[q[i]];
    for (let s = 0; s < K.k; s++) {
      if (!pc.poly.some((v) => v.tag.side === s)) continue;
      const nb = of.get(G.find(mul3(pc.M, G.gens[s])));
      if (nb === undefined || seen.has(nb)) continue;
      const n = app3(pc.M, K.normals[s]), c = out[nb];
      seen.add(nb); c.parent = pc.index; c.hinge = [-n[0], -n[1], -n[2]]; c.side = s; c.depth = pc.depth + 1; q.push(nb);
    }
  }
  if (seen.size !== out.length) throw new Error('unfold-sph: a piece of the tile hangs loose');
  return out;
}

// ---- the mesh --------------------------------------------------------------------------------------------------------
/** The paper coordinates of a point of the tile: the stereographic chart about the tile's middle. */
const chart = (p, out, o) => { const k = 1 / (1 + p[2]); out[o] = p[0] * k; out[o + 1] = p[1] * k; };
/** The middle of a polygon: the mean of its corners; of one that has none (half the sphere, whose corners lie round a circle), its pole. */
function middleOf(q) {
  const s = [0, 0, 0];
  for (const p of q) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
  if (Math.hypot(s[0], s[1], s[2]) > 0.05 * q.length) return unit(s);
  const a = [0, 0, 0];
  for (let j = 0; j < q.length; j++) { const x = cross(q[j], q[(j + 1) % q.length]); a[0] += x[0]; a[1] += x[1]; a[2] += x[2]; }
  return unit(a);
}
/**
 * The pieces as one mesh, no chord longer than `step`: { n, X (the points on the paper), piece, tri, uv }. A piece
 * is a fan about its middle; the pieces share no vertices (they move apart).
 */
function meshOf(pieces, step) {
  const X = [], pc = [], tri = [];
  for (const piece of pieces) {
    const q = piece.poly.map((v) => v.p), k = q.length, index = new Map(), c = middleOf(q);
    let span = 0;
    for (let j = 0; j < k; j++) span = Math.max(span, angle(c, q[j]), angle(q[j], q[(j + 1) % k]));
    const d = Math.max(2, Math.ceil(span / step));
    const add = (p) => {
      const key = Math.round(p[0] * 1e7) + ',' + Math.round(p[1] * 1e7) + ',' + Math.round(p[2] * 1e7);
      let i = index.get(key);
      if (i === undefined) { i = X.length / 3; index.set(key, i); X.push(p[0], p[1], p[2]); pc.push(piece.index); }
      return i;
    };
    for (let j = 0; j < k; j++) {
      const a = q[j], b = q[(j + 1) % k];
      const at = (r, i) => add(unit([c[0] * (d - r) + a[0] * (r - i) + b[0] * i, c[1] * (d - r) + a[1] * (r - i) + b[1] * i, c[2] * (d - r) + a[2] * (r - i) + b[2] * i]));
      for (let r = 0; r < d; r++) {
        for (let i = 0; i <= r; i++) {
          tri.push(at(r, i), at(r + 1, i), at(r + 1, i + 1));
          if (i < r) tri.push(at(r, i), at(r + 1, i + 1), at(r, i + 1));
        }
      }
    }
  }
  const n = pc.length, uv = new Float32Array(2 * n);
  for (let v = 0; v < n; v++) chart([X[3 * v], X[3 * v + 1], X[3 * v + 2]], uv, 2 * v);
  return { n, X: Float64Array.from(X), piece: Int32Array.from(pc), tri: Uint32Array.from(tri), uv };
}
/** A polygon's fan on the globe, its rings even there and of as few triangles as leave no chord longer than `step`. (A chord is as long as one over the rings, so the number is worked out from a coarse fan.) */
function evenFan(corners, step) {
  const at = (N, parts) => fanOf(corners, N, parts, [0, 0, 1], true), chord = ({ P, tri }) => { const U = P.map(unit); let d = 0; for (const t of tri) for (let i = 0; i < 3; i++) d = Math.max(d, angle(U[t[i]], U[t[(i + 1) % 3]])); return d; };
  const least = [1, 2].map((parts) => { let N = Math.max(1, Math.floor((6 * chord(at(6, parts))) / step)), F = at(N, parts); while (chord(F) > step) F = at(++N, parts); return F; });
  return least[0].tri.length <= least[1].tri.length ? least[0] : least[1];
}
/**
 * The mesh of the tile that folds: one triangulation of the cell T, in rings about its middle (vendor/folding/fan.js:
 * as fine as the ball it stands on at the start asks), carried to each piece by the piece's element and cut by the
 * tile's sides, as the flat and the hyperbolic tiles' are. So the pieces meet point on point along a crease, and
 * share its points, and the two sides of a seam have the same points: with a mesh of its own for each piece there were
 * cracks along them where he turned the ball (his note of Fri 11 Dec 2026, 20:35).
 * step: for a copy, which has only to lie on the globe: rings evenly spaced there, of as few triangles as leave no chord
 * longer than this. The globe of the copies is one triangulation of T carried by the group, whole from copy to copy too.
 */
function foldingMesh(K, pieces, P, step = 0) {
  const corners = K.poly.map((v) => v.p), { density, parts } = ringsFor(corners.length);
  // (read where great circles are straight lines, on the plane that touches the globe at T's middle; a lune's two corners have no place there)
  const low = corners.every((p) => p[2] > 0.05), V = low ? corners.map((p) => [p[0] / p[2], p[1] / p[2], 1]) : corners;
  const F = step > 0 ? evenFan(corners, step) : fanOf(V, density, parts, low ? null : [0, 0, 1]);
  const halves = P.map((v, j) => unit(cross(v.p, P[(j + 1) % P.length].p)));
  const X = [], pc = [], tri = [], index = new Map();
  const add = (p, piece) => {
    const key = Math.round(p[0] * 1e8) + ',' + Math.round(p[1] * 1e8) + ',' + Math.round(p[2] * 1e8);
    let i = index.get(key);
    if (i === undefined) { i = pc.length; index.set(key, i); X.push(p[0], p[1], p[2]); pc.push(piece); }
    return i;
  };
  for (const piece of pieces) {
    const W = F.P.map((p) => unit(app3(piece.M, p))), turned = det3(piece.M) < 0;
    for (const t of F.tri) {
      let q = turned ? [W[t[0]], W[t[2]], W[t[1]]] : [W[t[0]], W[t[1]], W[t[2]]];
      for (const m of halves) {
        const d = q.map((p) => dot(p, m));
        if (d.every((x) => x >= -1e-9)) continue;
        const kept = [];
        for (let i = 0; i < q.length; i++) {
          const j = (i + 1) % q.length;
          if (d[i] >= -1e-9) kept.push(q[i]);
          if ((d[i] > 1e-9 && d[j] < -1e-9) || (d[i] < -1e-9 && d[j] > 1e-9)) kept.push(unit([0, 1, 2].map((e) => (q[i][e] * d[j] - q[j][e] * d[i]) / (d[j] - d[i]))));
        }
        q = kept;
        if (q.length < 3) break;
      }
      if (q.length < 3) continue;
      const ids = q.map((p) => add(p, piece.index));
      for (let i = 1; i + 1 < ids.length; i++) if (ids[0] !== ids[i] && ids[i] !== ids[i + 1] && ids[0] !== ids[i + 1]) tri.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  const n = pc.length, uv = new Float32Array(2 * n);
  for (let v = 0; v < n; v++) chart([X[3 * v], X[3 * v + 1], X[3 * v + 2]], uv, 2 * v);
  return { n, X: Float64Array.from(X), piece: Int32Array.from(pc), tri: Uint32Array.from(tri), uv };
}
/** The mesh of a copy of the tile at rest on the globe. */
const copyMesh = (W) => foldingMesh(W.K, W.pieces, W.P, SPH.copyStep);
/** The tile's rim (one run for each of its edges on each piece) and its creases, as lines of points on the paper. */
function linesOf(pieces, G, step, pace = (x) => x) {
  const rims = [], creases = [];
  for (const pc of pieces) {
    const k = pc.poly.length;
    for (let j = 0; j < k; j++) {
      const a = pc.poly[j], b = pc.poly[(j + 1) % k], rim = a.tag.rim !== undefined, hinge = !rim && pc.parent >= 0 && a.tag.side === pc.side;
      if (!rim && !hinge) continue;
      const m = Math.max(2, Math.ceil(angle(a.p, b.p) / step) + 1), X = new Float64Array(3 * m);
      for (let i = 0; i < m; i++) X.set(mix(a.p, b.p, pace(i / (m - 1))), 3 * i);
      if (hinge) creases.push({ X, piece: pc.index });
      else rims.push({ X, piece: pc.index, g: a.tag.rim });
    }
  }
  // the edges: one for each element that pairs a side of the tile; a seam's two sides are one class
  const gs = [...new Set(rims.map((r) => r.g))], cls = new Map();
  let seams = 0;
  for (const g of gs) {
    if (det3(G.els[g].M) < 0) continue;
    const o = G.els[g].inv;
    if (cls.has(o)) cls.set(g, cls.get(o)); else cls.set(g, seams++);
  }
  for (const r of rims) { r.edge = gs.indexOf(r.g); r.kind = cls.has(r.g) ? 'zip' : 'mirror'; r.cls = cls.has(r.g) ? cls.get(r.g) : -1; }
  return { rims, creases, gs, seams };
}

// ---- the fold --------------------------------------------------------------------------------------------------------
// The 3-sphere x² + y² + z² + w² = 1, the paper its great sphere w = 0, the picture (x, y, z) / (1 − w): the paper is
// the unit sphere, w > 0 lies outside it.
const ident4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul4(A, B, out = new Array(16)) {
  const r = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[4 * i + j] = A[4 * i] * B[j] + A[4 * i + 1] * B[4 + j] + A[4 * i + 2] * B[8 + j] + A[4 * i + 3] * B[12 + j];
  for (let i = 0; i < 16; i++) out[i] = r[i];
  return out;
}
/**
 * The rotation of the 3-sphere by phi about the great circle of the paper with the unit normal n: it turns n toward
 * +w. A point of the paper at the distance d from the circle, on n's side, goes to w = sin d · sin phi: phi > 0
 * lifts that side off the paper, outward. At phi = ±π it is, on the paper, the reflection in the circle.
 */
export function rotCircle(n, phi, out = new Array(16)) {
  const c = Math.cos(phi) - 1, s = Math.sin(phi), N = [n[0], n[1], n[2], 0];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const ei = i === 3 ? 1 : 0, ej = j === 3 ? 1 : 0;
    out[4 * i + j] = (i === j ? 1 : 0) + c * (N[i] * N[j] + ei * ej) + s * (ei * N[j] - N[i] * ej);
  }
  return out;
}
/**
 * The fold of the tile (fold.js on the sphere): every piece turns about the side it shares with its parent by the
 * same angle, 0 to π, outward; and a point is pushed off its piece's sphere, before the piece is moved, by the
 * height h(u) = H · prod over the glued sides s of sqrt(dist(u, side s) / D_s) toward the inside of the globe.
 *   poser(t) -> pose(x, piece, height, out, o)   the picture's point of the tile point x of `piece`
 *   heightOf(x, piece)                            its height
 *   fill(t, pos)                                  every vertex of the mesh at t (1: closed)
 */
function foldOf(K, glued, pieces, mesh) {
  const gl = [];
  for (let i = 0; i < K.k; i++) if (glued[i]) gl.push(i);
  const far = gl.map((s) => Math.max(...K.poly.map((v) => Math.asin(Math.max(0, Math.min(1, dot(v.p, K.normals[s])))))));
  const profile = (u) => {
    if (!gl.length) return 0;
    let h = 1;
    for (let i = 0; i < gl.length; i++) {
      const d = Math.asin(Math.max(-1, Math.min(1, dot(u, K.normals[gl[i]]))));
      if (!(d > 0)) return 0;
      h *= Math.sqrt(d / far[i]);
    }
    return h;
  };
  const hv = new Float64Array(mesh.n), u = [0, 0, 0];
  let top = 0;
  for (let v = 0; v < mesh.n; v++) { app3(pieces[mesh.piece[v]].Minv, [mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]], u); hv[v] = profile(u); if (hv[v] > top) top = hv[v]; }
  const H = top > 0 ? (SPH.plump * K.inradius) / top : 0;
  for (let v = 0; v < mesh.n; v++) hv[v] *= H;
  const heightOf = (x, piece) => H * profile(app3(pieces[piece].Minv, x, u));
  const still = !gl.length || pieces.length < 2;
  const order = [];
  for (let q = [0], h = 0; h < q.length; h++) { order.push(q[h]); for (const pc of pieces) if (pc.parent === q[h]) q.push(pc.index); }
  const mats = pieces.map(() => ident4()), rot = new Array(16), sch = [0, 0];
  let tAt = NaN, beta = 0;
  function setTime(t) {
    if (t === tAt) return;
    tAt = t;
    hingeSchedule(t, sch);
    beta = sch[1];
    for (const c of order) {
      const pc = pieces[c];
      if (pc.parent < 0) { mats[c] = ident4(); continue; }
      mul4(mats[pc.parent], rotCircle(pc.hinge, sch[0], rot), mats[c]);
    }
  }
  function place(x0, x1, x2, piece, h, out, o = 0) {
    const M = mats[piece], bh = beta * h, ch = bh ? Math.cos(bh) : 1, d = bh ? -Math.sin(bh) : 0, a = x0 * ch, b = x1 * ch, c = x2 * ch;
    const k = 1 / (1 - (M[12] * a + M[13] * b + M[14] * c + M[15] * d));
    out[o] = (M[0] * a + M[1] * b + M[2] * c + M[3] * d) * k; out[o + 1] = (M[4] * a + M[5] * b + M[6] * c + M[7] * d) * k; out[o + 2] = (M[8] * a + M[9] * b + M[10] * c + M[11] * d) * k - 1;
    return out;
  }
  return {
    still, H, heights: hv, heightOf,
    poser(t) { setTime(t); return (x, piece, h, out = [0, 0, 0], o = 0) => place(x[0], x[1], x[2], piece, h, out, o); },
    fill(t, pos) { setTime(t); const X = mesh.X, P = mesh.piece; for (let v = 0, n = mesh.n; v < n; v++) place(X[3 * v], X[3 * v + 1], X[3 * v + 2], P[v], hv[v], pos, 3 * v); return pos; },
    stops: [{ t: 0, label: 'flat' }, { t: 1, label: 'closed' }], duration: still ? 0 : SPH.seconds,
  };
}

// ---- the print: The Folding's comma on the sphere ---------------------------------------------------------------------
/** The comma of head radius sigma and curl e, its head at the pole (print.js commaSpine): [{ c, R }], discs of the sphere. */
function commaDiscs(sigma, e, n = 96) {
  const K = SHAPE, RAD = PI / 180;
  const L = K.L0 + (K.L1 - K.L0) * e, Th = (K.turn0 + (K.turn1 - K.turn0) * e) * RAD, m = K.late0 + (K.late1 - K.late0) * e;
  const cEnd = Math.acos(Math.pow(K.tip, 1 / K.taper)), w = (t) => Math.pow(Math.cos(cEnd * t), K.taper), th = (t) => PI / 2 + Th * ((1 - m) * t + m * t * t);
  const d = (sigma * L) / n, cd = Math.cos(d), sd = Math.sin(d), out = [{ c: [0, 0, 1], R: sigma * w(0) }];
  let F = rot3([0, 0, 1], th(0));
  for (let i = 1; i <= n; i++) {
    const half = (th(i / n) - th((i - 1) / n)) / 2, co = Math.cos(half), si = Math.sin(half);
    // a step: half the turn, the step's length straight on, the other half of the turn
    F = mul3(F, [co * cd * co - si * si, -co * cd * si - si * co, co * sd, si * cd * co + co * si, -si * cd * si + co * co, si * sd, -sd * co, sd * si, cd]);
    out.push({ c: unit([F[2], F[5], F[8]]), R: sigma * w(i / n) });
  }
  return out;
}
/** A comma about the pole, as large as fits within `room` of it and its head no larger than `most`, turned by `turn`. */
function commaIn(room, most, turn, e) {
  const make = (sigma) => {
    const ds = commaDiscs(sigma, e), s = [0, 0, 0];
    for (const d of ds) { s[0] += d.c[0]; s[1] += d.c[1]; s[2] += d.c[2]; }
    const m = unit(s);
    let far = 0;
    for (const d of ds) far = Math.max(far, angle(m, d.c) + d.R);
    return { ds, m, far };
  };
  let lo = 0, hi = most, C = make(hi);
  if (C.far > room) {
    for (let it = 0; it < 22; it++) { const mid = (lo + hi) / 2; C = make(mid); if (C.far > room) hi = mid; else lo = mid; }
    C = make(lo);
  }
  const A = mul3(rot3([0, 0, 1], turn), toPole(C.m));
  return C.ds.map((d) => ({ c: app3(A, d.c), R: d.R }));
}
/** The print of the tile: one comma in the middle of T and its copies under G, baked over the tile's square of the chart. */
function printOf(W) {
  const { K, G, P } = W, q = [0, 0];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i++) {
    for (let k = 0; k < 24; k++) { chart(mix(P[i].p, P[(i + 1) % P.length].p, k / 24), q, 0); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  }
  const side = Math.max(x1 - x0, y1 - y0) * 1.18, box = [(x0 + x1) / 2 - side / 2, (y0 + y1) / 2 - side / 2, side];
  // (half the sphere stands as a dome seen from the side, its middle on top and out of sight: its comma lies on its
  // flank, `commaAt` from the middle toward −y, the side unfold.js turns to the eye)
  const at = W.def.commaAt || 0, room = K.inradius - at;
  let marks = commaIn(SPH.room * room, Math.min(SPH.sigmaMost * room, SPH.headMost), 0.6, 0.75);
  if (at || W.def.cross) {
    const A = W.def.cross ? rot3([0, 1, 0], W.def.cross === 1 ? -0.46 : 0.82) : rot3([1, 0, 0], at);
    marks = marks.map((d) => ({ c: app3(A, d.c), R: d.R }));
  }
  // (a head of few texels would be a blot: a tile whose cell is small beside it takes the larger texture)
  const size = marks[0].R * 0.5 < 9 * (side / PRINT_SIZE.small) ? PRINT_SIZE.large : PRINT_SIZE.small;
  const cx = box[0] + side / 2, cy = box[1] + side / 2, half = side / 2 + 6 * (side / size), discs = [], c = [0, 0, 0];
  for (const e of G.els) {
    if (e.par) continue;
    for (const d of marks) {
      app3(e.M, d.c, c);
      const dc = Math.acos(Math.max(-1, Math.min(1, c[2])));
      if (dc + d.R > PI - 0.05) continue;                    // (round the antipode of the tile's middle: far outside the square)
      const a = Math.tan((dc - d.R) / 2), b = Math.tan((dc + d.R) / 2), l = Math.hypot(c[0], c[1]), mm = (a + b) / 2, r = (b - a) / 2;
      const x = l > 1e-300 ? (c[0] / l) * mm : 0, y = l > 1e-300 ? (c[1] / l) * mm : 0;
      if (Math.abs(x - cx) > half + r || Math.abs(y - cy) > half + r) continue;
      discs.push(x, y, r);
    }
  }
  return { ...bakeDiscs(Float64Array.from(discs), box, size), marks };
}

// ---- the world of a key ----------------------------------------------------------------------------------------------
const worlds = new Map();
/** Why a key has no world: the error that stopped its making (for tests). */
export const sphErrors = new Map();
/** The geometry of a key (made once), or null: { def, K, glued, G, P, pieces, mesh, lines, fold, features, area }. */
export function sphWorld(key) {
  if (worlds.has(key)) return worlds.get(key);
  const def = defOf(key);
  let W = null;
  if (def?.cross) W = projectiveWorld(def);
  else if (def) {
    try {
      const K = def.cell[0] === 'lune' ? luneCell(def.cell[1]) : triangleCell(def.cell[1], def.cell[2], def.cell[3]);
      const glued = def.glued.map(Boolean), G = groupOf(K, glued), P = tileOf(G);
      if (!P || P.length < 3) throw new Error('unfold-sph: no tile');
      const pieces = piecesOf(K, G, P), mesh = foldingMesh(K, pieces, P), lines = linesOf(pieces, G, Math.min(SPH.edgeStep, SPH.lineShare * Math.sqrt(areaOf(P))), along), fold = foldOf(K, glued, pieces, mesh);
      const features = [];
      for (let i = 0; i < K.k; i++) {
        const a = glued[(i + K.k - 1) % K.k], b = glued[i], m = K.orders[i];
        if (m < 2) features.push(null);                       // (the bare mirror: its circle has no corner)
        else if (a && b) features.push({ kind: 'cone', order: m, label: String(m) });
        else if (!a && !b) features.push({ kind: 'corner', order: m, label: '∗' + m });
        else {
          if (m % 2) throw new Error('unfold-sph: a glued side and a mirror meet at an odd corner');
          features.push(m > 2 ? { kind: 'corner', order: m / 2, label: '∗' + m / 2 } : null);
        }
      }
      W = { def, K, glued, G, P, pieces, mesh, lines, fold, features, area: areaOf(P), order: G.els.filter((e) => !e.par).length };
    } catch (e) { W = null; sphErrors.set(key, e); }
  }
  worlds.set(key, W);
  return W;
}

// ---- the scene -------------------------------------------------------------------------------------------------------
export function buildUnfoldSph(key) {
  const W = sphWorld(key);
  if (!W) return null;
  const { def, K, pieces, mesh, lines, fold, features } = W, n = mesh.n, x = [0, 0, 0];
  const seamOf = new Map();
  const edges = lines.rims.map((b) => {
    const k = b.X.length / 3, h = new Float64Array(k), mirror = b.kind === 'mirror', seam = mirror ? -1 : b.cls;
    for (let i = 0; i < k; i++) { x[0] = b.X[3 * i]; x[1] = b.X[3 * i + 1]; x[2] = b.X[3 * i + 2]; h[i] = fold.heightOf(x, b.piece); }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, color: mirror ? null : hexToRgb(classColor(seam)), seam, X: b.X, cells: new Int32Array(k).fill(b.piece), h, out: new Float32Array(3 * k) };
  });
  const creases = lines.creases.map((c) => ({ X: c.X, cell: c.piece, out: new Float32Array(c.X.length) }));
  const cones = [];
  features.forEach((f, i) => { if (f) cones.push({ q: K.verts[i], cell: 0, h: fold.heightOf(K.verts[i], 0), order: f.order, onMirror: f.kind === 'corner', label: f.label, cls: i, p: [0, 0, 0] }); });
  let print = null;
  try { print = printOf(W); } catch { print = null; }
  const scene = {
    id: key,
    group: { id: key, fold: def.cross ? 'projective' : fold.still ? 'disc' : 'hinge', shape: def.shape },
    domain: null, fold: { still: fold.still, stops: fold.stops, duration: fold.duration },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops: fold.stops, duration: fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    // (the leaf of each piece when the surface is closed, for a first leg that asks: T behind, its flaps toward the eye)
    sides: new Map(pieces.map((pc) => [pc.index, pc.depth % 2 ? 1 : -1])),
    // (globe: where the tile's sphere is, with its corners in the key's order, for a figure that is that piece of a sphere: unfold.js)
    hyp: { geo: 's', round: true, globe: { centre: [0, 0, -1], radius: 1, mid: [0, 0, 1], verts: K.verts.filter((v, i) => K.orders[i] >= 2) }, W, flat: null, map: mapUnfoldSph, own: { tilingOf: tilingOfSph, mapTiling: mapTilingSph, tilingLines: tilingLinesSph, wordsAt: wordsAtSph, frameOverPattern: frameOverPatternSph } },
  };
  if (def.cross) { scene.hyp.placeOn = placeProjective; scene.seenTop = 1; }
  return initHypScene(scene, mapUnfoldSph);
}

/** The scene at t (1 the surface, 0 the flat tile): what unfold-hyp.js's mapUnfoldHyp fills. */
export function mapUnfoldSph(scene, t) {
  t = clamp01(t);
  const { fold } = scene.hyp.W, { pos, n } = scene, x = [0, 0, 0];
  fold.fill(t, pos);
  const pose = fold.poser(t);
  let bad = 0;
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  const put = (X, i, piece, h, out, o) => {
    x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2];
    pose(x, piece, h, out, o);
    if (!Number.isFinite(out[o] + out[o + 1] + out[o + 2])) { bad++; out[o] = out[o + 1] = out[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.cells[i], e.h[i], e.out, 3 * i);
  if (fold.arrows) fold.arrows(t, scene.edges);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.cell, 0, c.out, 3 * i);
  for (const c of scene.cones) { pose(c.q, c.cell, c.h, c.p, 0); if (!Number.isFinite(c.p[0] + c.p[1] + c.p[2])) { bad++; c.p[0] = c.p[1] = c.p[2] = 0; } }
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

// ---- the pattern: the tile's copies over the globe --------------------------------------------------------------------
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/**
 * The plan of the copies (tiling.js buildPlan): the tile's copies grow out of it across its own edges, breadth first;
 * the first layer seam by seam and mirror by mirror, the later layers each at once.
 *   { copies: [{ index, g, M, parent, depth, pair, centre, flip, t0, t1 }], pairs: [{ g, motion, key }], layers, phases, T, stops }
 */
export function sphPlan(W) {
  if (W.plan) return W.plan;
  const { G, lines } = W;
  const pairs = lines.gs.map((g) => {
    const motion = motionOf(G.els[g].M), cls = lines.rims.find((r) => r.g === g).cls;
    // (a mirror's normal points into the tile, so that the tile's side goes under)
    if (motion.normal && motion.normal[2] < 0) {
      motion.normal = motion.normal.map((v) => -v);
      if (motion.twist) motion.twist = -motion.twist;
    }
    return { g, motion, key: cls < 0 ? 'm' + g : 'z' + cls };
  });
  const centre = W.centre || [0, 0, 1]; // a projective sector has the pole on its boundary
  const copies = [{ index: 0, g: 0, M: ident3(), parent: -1, depth: 0, pair: -1, centre, flip: 0 }], at = new Map([[0, 0]]);
  for (let layer = [0]; layer.length;) {
    const found = new Map();
    for (const a of layer) {
      for (let i = 0; i < pairs.length; i++) {
        const el = G.find(mul3(copies[a].M, G.els[pairs[i].g].M));
        if (el === undefined) throw new Error('unfold-sph: a copy is not of the group');
        if (at.has(el)) continue;
        const was = found.get(el);
        // (the parent nearest the tile: the pattern grows outward)
        if (!was || copies[a].centre[2] > copies[was.parent].centre[2] + 1e-9) found.set(el, { parent: a, pair: i });
      }
    }
    const next = [];
    for (const [el, f] of found) {
      const M = G.els[el].M, id = copies.length;
      at.set(el, id);
      copies.push({ index: id, g: el, M, parent: f.parent, depth: copies[f.parent].depth + 1, pair: f.pair, centre: app3(M, centre), flip: det3(M) < 0 ? 1 : 0 });
      next.push(id);
    }
    layer = next;
  }
  const layers = copies.reduce((k, c) => Math.max(k, c.depth), 0), phases = [], firstKeys = [];
  for (const c of copies) if (c.depth === 1 && !firstKeys.includes(pairs[c.pair].key)) firstKeys.push(pairs[c.pair].key);
  let t = 0;
  for (const key of firstKeys) {
    const members = copies.filter((c) => c.depth === 1 && pairs[c.pair].key === key);
    phases.push({ layer: 1, key, t0: t, t1: t + TIMING.first, copies: members.map((c) => c.index), pair: members[0].pair });
    t += TIMING.first;
  }
  const later = [];
  for (let k = 2; k <= layers; k++) later.push(Math.max(TIMING.min, TIMING.next * TIMING.decay ** (k - 2)));
  const sum = later.reduce((s, v) => s + v, 0), squeeze = sum > TIMING.later ? TIMING.later / sum : 1;
  for (let k = 2; k <= layers; k++) {
    const d = later[k - 2] * squeeze;
    phases.push({ layer: k, key: 'layer' + k, t0: t, t1: t + d, copies: copies.filter((c) => c.depth === k).map((c) => c.index), pair: -1 });
    t += d;
  }
  phases.forEach((ph, i) => { for (const c of ph.copies) { copies[c].t0 = ph.t0; copies[c].t1 = ph.t1; copies[c].phase = i; } });
  copies[0].t0 = copies[0].t1 = 0; copies[0].phase = -1;
  const total = Math.max(t, 0.5);
  W.plan = { copies, pairs, at, layers, phases, T: total, stops: phases.slice(0, -1).map((ph) => ({ t: ph.t1 / total, label: '' })) };
  return W.plan;
}
/**
 * Where a copy stands at s of its way (0 on its parent, 1 at rest): a function that puts the tile's point (x, y, z)
 * of the paper into out, in the picture's coordinates.
 *   a turn         about its point, the short way, a hair over the paper while it goes
 *   a mirror       the 3-sphere's turn about the mirror's circle, the tile's side going under: through the inside
 *                  of the globe (and with its twist, for a turn-and-mirror)
 */
function placer(W, c, s) {
  const plan = sphPlan(W), A = new Array(9);
  if (c.index === 0 || s >= 1) {
    const M = c.M;
    return (x, y, z, out, o) => { out[o] = M[0] * x + M[1] * y + M[2] * z; out[o + 1] = M[3] * x + M[4] * y + M[5] * z; out[o + 2] = M[6] * x + M[7] * y + M[8] * z - 1; };
  }
  const P = plan.copies[c.parent].M, mo = plan.pairs[c.pair].motion;
  if (mo.kind === 'rotation') {
    const R = mul3(P, rot3(mo.axis, s * mo.angle)), bump = Math.sin(PI * s), k = 1 + SPH.over * Math.sqrt(W.area) * (1 + SPH.overStep * (c.index % 5)) * Math.sqrt(bump > 0 ? bump : 0);
    for (let i = 0; i < 9; i++) A[i] = R[i] * k;
    return (x, y, z, out, o) => { out[o] = A[0] * x + A[1] * y + A[2] * z; out[o + 1] = A[3] * x + A[4] * y + A[5] * z; out[o + 2] = A[6] * x + A[7] * y + A[8] * z - 1; };
  }
  const n = mo.normal, B = mo.twist ? rot3(n, s * mo.twist) : null, cf = Math.cos(PI * s) - 1, sf = -Math.sin(PI * s);
  return (x, y, z, out, o) => {
    let px = x, py = y, pz = z;
    if (B) { px = B[0] * x + B[1] * y + B[2] * z; py = B[3] * x + B[4] * y + B[5] * z; pz = B[6] * x + B[7] * y + B[8] * z; }
    const a = px * n[0] + py * n[1] + pz * n[2], k = 1 / (1 - a * sf);
    px = (px + cf * a * n[0]) * k; py = (py + cf * a * n[1]) * k; pz = (pz + cf * a * n[2]) * k;
    out[o] = P[0] * px + P[1] * py + P[2] * pz; out[o + 1] = P[3] * px + P[4] * py + P[5] * pz; out[o + 2] = P[6] * px + P[7] * py + P[8] * pz - 1;
  };
}
const progress = (c, tau) => (c.index === 0 ? 1 : tau <= c.t0 ? 0 : tau < c.t1 ? ((s) => (s > START_S ? s : 0))(ease((tau - c.t0) / (c.t1 - c.t0))) : 1);

/** The pattern of a scene, made at the first call (tiling.js buildTiling): one mesh for all the copies. */
export function tilingOfSph(scene) {
  if (scene.tiling) return scene.tiling;
  const W = scene.hyp.W, plan = sphPlan(W), copies = plan.copies, K = copies.length;
  const meshAt = W.coarse || ((step) => meshOf(W.pieces, step));
  // (a cross-cap's disc is a grid, whose longest chord is the diagonal of a square)
  const own = W.mesh, low = W.coarse ? W.coarse(SPH.copyStep / Math.SQRT2) : copyMesh(W);
  // the tile keeps the mesh it is folded with, so nothing moves where the fold hands over to the pattern
  const off = new Uint32Array(K + 1);
  for (let k = 0; k < K; k++) off[k + 1] = off[k] + (k ? low.n : own.n);
  const n = off[K], m = own.tri.length + (K - 1) * low.tri.length;
  const pos = new Float32Array(3 * n), tri = new Uint32Array(m), uv = new Float32Array(2 * n);
  for (let k = 0, o = 0; k < K; k++) {
    const L = k ? low : own;
    uv.set(L.uv, 2 * off[k]);
    for (let i = 0; i < L.tri.length; i++) tri[o + i] = L.tri[i] + off[k];
    o += L.tri.length;
  }
  // the outlines: every copy's edges; one that two copies share is drawn by the earlier of the two once both lie
  const outlines = [], rims = W.coarse ? W.lines.rims : linesOf(W.pieces, W.G, SPH.edgeStep).rims;       // (a cross-cap's disc has its own: unfold-projective.js)
  for (const c of copies) {
    if (!c.index) continue;
    for (const b of rims) {
      const nb = plan.at.get(W.G.find(mul3(c.M, W.G.els[b.g].M)));
      outlines.push({ copy: c.index, edge: b.edge, kind: b.kind, cls: b.cls, X: b.X, out: new Float32Array(b.X.length), shown: false, moving: false, under: false, alpha: 1, dup: nb !== undefined && nb < c.index ? nb : -1, first: c.depth === 1, state: -1 });
    }
  }
  // the points a copy is framed by: of its rim and of its inside, none further than SPH.hullStep from the next
  const hull = [], hx = meshAt(SPH.hullStep).X;
  for (let i = 0; i < hx.length; i += 3) hull.push([hx[i], hx[i + 1], hx[i + 2]]);
  const T = {
    W, plan, copies, layers: plan.layers, own, low, off, n, pos, tri, uv, outlines, hull, state: new Int8Array(K).fill(-1), sOf: new Float32Array(K),
    // (a copy that lies on the globe, or rides over it on its way round a point, is shaded as the globe is: render3d.js, roundNormals)
    round: { of: new Uint8Array(n), c: [scene.hyp.globe.centre] },
    frame: null, radius: scene.hyp.flat ? scene.hyp.flat.radius : 1, shown: 0, u: -1, size: Math.sqrt(W.area),
  };
  scene.tiling = T;
  return T;
}

/** The pattern at u (0 the tile alone, 1 every copy made): fills T.pos, the outlines and T.frame. */
export function mapTilingSph(scene, u) {
  const T = tilingOfSph(scene), { W, plan, copies, off, pos, state, sOf } = T, tau = clamp01(u) * plan.T, tmp = [0, 0, 0];
  if (scene.t !== 0) mapUnfoldSph(scene, 0);
  let shown = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const fns = new Array(copies.length);
  for (let k = 0; k < copies.length; k++) {
    const c = copies[k], s = progress(c, tau), code = s <= 0 ? 0 : s >= 1 ? 2 : 1;
    sOf[k] = s;
    if (code) {
      shown++;
      const f = fns[k] = placer(W, c, s);
      for (const h of T.hull) { f(h[0], h[1], h[2], tmp, 0); if (tmp[0] < x0) x0 = tmp[0]; if (tmp[0] > x1) x1 = tmp[0]; if (tmp[1] < y0) y0 = tmp[1]; if (tmp[1] > y1) y1 = tmp[1]; if (tmp[2] < z0) z0 = tmp[2]; if (tmp[2] > z1) z1 = tmp[2]; }
    }
    if (code !== 1 && state[k] === code) continue;
    state[k] = code;
    const L = k ? T.low : T.own, X = L.X, nv = L.n;
    let o = 3 * off[k];
    T.round.of.fill(code === 2 || (code === 1 && plan.pairs[c.pair].motion.kind === 'rotation') ? 1 : 0, off[k], off[k + 1]);
    if (code === 0) { for (let v = 0; v < nv; v++, o += 3) { pos[o] = 0; pos[o + 1] = 0; pos[o + 2] = 0; } continue; }
    const f = fns[k];
    for (let v = 0; v < nv; v++, o += 3) f(X[3 * v], X[3 * v + 1], X[3 * v + 2], pos, o);
  }
  // the frame: the sphere about the middle of the box of what is shown (the whole globe at the end)
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < copies.length; k++) {
    if (!state[k]) continue;
    for (const h of T.hull) { fns[k](h[0], h[1], h[2], tmp, 0); r2 = Math.max(r2, (tmp[0] - cx) ** 2 + (tmp[1] - cy) ** 2 + (tmp[2] - cz) ** 2); }
  }
  // (every copy made: the globe itself)
  T.frame = shown === copies.length && tau >= plan.T ? { center: [0, 0, -1], radius: 1 } : { center: [cx, cy, cz], radius: Math.sqrt(r2) || T.radius };
  for (const L of T.outlines) {
    const k = L.copy, code = state[k];
    L.shown = code > 0 && !(code === 2 && L.dup >= 0 && state[L.dup] === 2); L.moving = code === 1;
    if (!code) { L.state = 0; continue; }
    if (code === 2 && L.state === 2) continue;
    L.state = code;
    L.under = code === 1 && plan.pairs[copies[k].pair].motion.kind !== 'rotation';
    const f = fns[k], p = L.X, o = L.out;
    for (let i = 0, kk = p.length / 3; i < kk; i++) f(p[3 * i], p[3 * i + 1], p[3 * i + 2], o, 3 * i);
  }
  T.shown = shown; T.u = u; T.tau = tau;
  return T;
}

/** The pattern's lines (unfold-hyp.js tilingLinesHyp, without the disc's rim). */
export function tilingLinesSph(scene, u, k = 1, look = {}) {
  const T = tilingOfSph(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const seamColour = (e) => (look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);
  const ca = scene.fold.still ? 0 : 1 - smooth(u / CREASE_GONE);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  const byEdge = new Map(scene.edges.map((e) => [e.edge, e]));
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    const first = L.moving && L.first, e = byEdge.get(L.edge);
    lines.push({ points: L.out, color: first && e ? seamColour(e) : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, alpha: 1, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror') lines.push({ points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin, alpha: 1, xray: L.under ? 0 : 0.3 });
  pushBaseEdges(lines, scene, k, look, seamColour);
  return lines;
}

/** The words for what acts (tiling.js planCaption). */
export function wordsAtSph(scene, st) {
  const n = scene?.hyp.W.def.cross;
  if (n && st?.t > 0 && st.t < 1) return n > 1 && st.t < MERIDIAN_CUT ? 'A sector opens at the cone point.' : 'Matching arrows mark opposite points of the same seam.';
  if (!scene || !st || st.t > 0 || !(st.tile > 1e-4 && st.tile < 1 - 1e-4)) return '';
  const plan = sphPlan(scene.hyp.W), tau = clamp01(st.tile) * plan.T, ph = plan.phases.find((p) => tau > p.t0 && tau <= p.t1);
  if (!ph) return '';
  if (ph.layer > 1) return `layer ${ph.layer} of ${plan.layers}`;
  const m = plan.pairs[ph.pair].motion;
  if (m.kind === 'rotation') {
    const order = Math.round((2 * PI) / Math.abs(m.angle));
    return order === 2 ? 'a half-turn about the cone point 2' : `turns by ±2π/${order} about the cone point ${order}`;
  }
  if (n) return n === 1 ? 'Every point goes to its opposite on the globe.' : 'A turn by π/' + n + ' across the equator.';
  return m.kind === 'reflection' ? 'turns over its mirror, under the paper' : 'turns over its mirror while it turns about a point';
}

// ---- the eye over the pattern (unfold.js eyeOverPattern, over the globe) -----------------------------------------------
const eyes = new WeakMap(), GLOBE = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function eyeOverPatternSph(scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOfSph(scene), { W, plan, copies, hull } = T;
  if (scene.t !== 0) mapUnfoldSph(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k), buf = new Float32Array(3 * (copies.length * hull.length + GLOBE.length));
  const at = (u) => {
    const tau = clamp01(u) * plan.T;
    let m = 0;
    for (const c of copies) {
      const s = progress(c, tau);
      if (!(s > 0)) continue;
      const f = placer(W, c, s);
      for (const h of hull) { f(h[0], h[1], h[2], buf, m); m += 3; }
    }
    // (every copy made: the globe itself, to its six ends)
    if (u >= 1) for (const g of GLOBE) { buf[m] = g[0]; buf[m + 1] = g[1]; buf[m + 2] = g[2] - 1; m += 3; }
    return m;
  };
  // Every copy made: the picture is the globe, and the eye's frame is the globe's own, about the globe's middle. A
  // turn of the picture then turns the globe about itself, as the page's other globes turn (his note of Fri 11 Dec
  // 2026, 18:12, on ∗532 unfolded: "when I'm spinning with my fingers, the sphere is not centered, so it's wobbling.
  // … It should spin in the exact same way as the other spheres"). The frame used to be grown from the figure's, to
  // hold the figure's place and the globe both: its middle stood 15 to 66 % of the globe's radius off the globe's.
  // So this way is not finalizeEyeWay's nest of frames: the frame goes to the globe's middle and never narrows
  // (a globe smaller than the figure's frame keeps that frame's width). Every point shown is on or in the globe,
  // which the last frame holds, so a point once inside stays inside to the end (below: the smaller root).
  const G = scene.hyp.globe, dc = [G.centre[0] - F0.c[0], G.centre[1] - F0.c[1], G.centre[2] - F0.c[2]], dl = Math.hypot(dc[0], dc[1], dc[2]);
  const dr = Math.max(G.radius, F0.r * (1 + 1e-6)) - F0.r, rho = (F0.r + dr) / F0.r, A = dl * dl - dr * dr, lg = Math.log(rho);
  const eye = { scene, k, F0, dc, dr, rho, g: new Float32Array(EYE_STEPS + 1) };
  eyes.set(place, eye);
  if (!(dl > 1e-9 * F0.r) && !(dr > 1e-5 * F0.r)) return eye;                 // (the figure's frame is the globe's already)
  const g = eye.g, c0 = F0.c, r0 = F0.r;
  for (let i = 1; i <= EYE_STEPS; i++) {
    const m = at(i / EYE_STEPS);
    let x = 0;
    for (let o = 0; o < m; o += 3) {
      const px = buf[o] - c0[0], py = buf[o + 1] - c0[1], pz = buf[o + 2] - c0[2], C = px * px + py * py + pz * pz - r0 * r0;
      if (C <= 0) continue;
      const B = px * dc[0] + py * dc[1] + pz * dc[2] + r0 * dr, den = B + Math.sqrt(Math.max(0, B * B - A * C)), q = den > 0 ? C / den : 1;
      if (q > x) x = q;
    }
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  g[EYE_STEPS] = 1;                                                            // (the whole pattern: the globe's own frame, wherever the last copy left the eye)
  return smoothEyeWay(eye);
}
export const frameOverPatternSph = (scene, place, pad, u, frameIn) => evalEyeFrame(eyeOverPatternSph(scene, place, pad, frameIn), place, u);

export const __test = { copyMesh };
