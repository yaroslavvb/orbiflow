// round-plate.js — spherical mirror fundamental domains (*, *nn, *pqr) mapped onto 3D surface-tab plates.
// (Tested directly by test/round-plate.test.js.)

import { dot3 as dot, cross3 as cross, norm3 as unit } from './gl-math.js';

const TAU = 2 * Math.PI;
const mix3 = (ka, a, kb, b) => [ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]];
const acosc = (x) => Math.acos(Math.max(-1, Math.min(1, x)));

/** The point `t` of the way along the great circle's arc from a to b (unit vectors, less than a half turn apart). */
function along(a, b, t) {
  const w = acosc(dot(a, b)), s = Math.sin(w);
  return s < 1e-9 ? a.slice() : unit(mix3(Math.sin((1 - t) * w) / s, a, Math.sin(t * w) / s, b));
}

/**
 * The mirror polygon whose corners have the orders given, in turn, on the sphere of radius 1:
 *   []         half the sphere, its edge the equator (∗);
 *   [n, n]     the lune between two meridians π/n apart, pole to pole (∗nn);
 *   [p, q, r]  the triangle with the angles π/p, π/q, π/r (∗pqr), its sides by the spherical law of cosines.
 * Returns { verts (its corners, unit vectors, counter-clockwise as seen from outside the sphere), angles (the
 * angle at each), sides (side i runs from corner i to the next: n + 1 points, both ends in; the hemisphere has one
 * side, a closed ring of 4n points), mid (the unit vector of its middle), area }, or null where the sphere holds
 * no such polygon (three corners with 1/p + 1/q + 1/r ≤ 1, two unequal corners, any other count).
 */
export function spherePolygon(orders, n = 32) {
  const K = orders.length;
  if (K === 0) {
    const ring = [];
    for (let i = 0; i < 4 * n; i++) { const a = (TAU * i) / (4 * n); ring.push([Math.cos(a), Math.sin(a), 0]); }
    return { verts: [], angles: [], sides: [ring], mid: [0, 0, 1], area: TAU };
  }
  if (!orders.every((m) => Number.isFinite(m) && m >= 2)) return null;
  if (K === 2) {
    if (orders[0] !== orders[1]) return null;
    // The middle looks along +x; seen from there (z up, y to the right) the edge runs counter-clockwise: down the
    // meridian on the left, up the one on the right.
    const half = Math.PI / (2 * orders[0]);
    const mer = (phi, down) => {
      const out = [];
      for (let i = 0; i <= n; i++) { const th = (Math.PI * (down ? i : n - i)) / n; out.push([Math.sin(th) * Math.cos(phi), Math.sin(th) * Math.sin(phi), Math.cos(th)]); }
      return out;
    };
    return { verts: [[0, 0, 1], [0, 0, -1]], angles: [2 * half, 2 * half], sides: [mer(-half, true), mer(half, false)], mid: [1, 0, 0], area: 4 * half };
  }
  if (K === 3) {
    const [A, B, C] = orders.map((m) => Math.PI / m);
    if (!(A + B + C > Math.PI + 1e-9)) return null;
    // The side facing each corner (the law of cosines for angles); corner A at the pole, B on the meridian 0, C on
    // the meridian A.
    const b = acosc((Math.cos(B) + Math.cos(C) * Math.cos(A)) / (Math.sin(C) * Math.sin(A)));
    const c = acosc((Math.cos(C) + Math.cos(A) * Math.cos(B)) / (Math.sin(A) * Math.sin(B)));
    const verts = [[0, 0, 1], [Math.sin(c), 0, Math.cos(c)], [Math.sin(b) * Math.cos(A), Math.sin(b) * Math.sin(A), Math.cos(b)]];
    const sides = verts.map((v, i) => { const w = verts[(i + 1) % 3], out = []; for (let j = 0; j <= n; j++) out.push(along(v, w, j / n)); return out; });
    return { verts, angles: [A, B, C], sides, mid: unit([verts[0][0] + verts[1][0] + verts[2][0], verts[0][1] + verts[1][1] + verts[2][1], verts[0][2] + verts[1][2] + verts[2][2]]), area: A + B + C - Math.PI };
  }
  return null;
}

// Where the eye stands when the figure opens: its azimuth and elevation (gl3.js takes its home view from here), and
// the same as three directions of a plate's own (u to the right, v up, h to the front: a plate faces the world's y,
// figure.js plateToWorld): e to the eye, r to the right of the picture, up up the picture.
export const HOME_EYE = { az: -0.32, el: 0.2 };
export function homeAxes() {
  const ce = Math.cos(HOME_EYE.el), se = Math.sin(HOME_EYE.el), ca = Math.cos(HOME_EYE.az), sa = Math.sin(HOME_EYE.az);
  const e = [sa * ce, se, ca * ce], r = [ca, 0, -sa];
  return { e, r, up: cross(e, r) };
}
// How the two pieces that reach half round the sphere are turned to the eye at home, so that all of their edge is
// in sight. The lune: its poles to the left and right of the picture, both on its outline, and its middle a
// little below the line of sight (the eye looks at it from above its middle meridian). The hemisphere: its pole up
// the picture and a little past the upright, away from the eye, so that the eye looks in under the edge and the
// edge shows whole, a ring about the foot of a dome.
export const LUNE_DIP = (18 * Math.PI) / 180, DOME_TIP = (104 * Math.PI) / 180;
// The hemisphere stands on the upper half of its own sphere: the sphere's middle is set this much of the radius
// below the plate's, so that the dome is in the middle of the picture (and is 4 in a hundred smaller for it).
export const DOME_SINK = 0.3;

/**
 * The polygon laid on a plate, a piece of a sphere of radius R about the point c of the plate (u, v, h):
 *   three corners: its middle to the plate's front, its side 0 along the bottom, the lowest point of its edge in
 *     the plate's plane (h = 0), and R such that the piece reaches `reach` from the plate's middle;
 *   two corners: the sphere's middle at the plate's, R = reach, and the piece turned to the eye at home (LUNE_DIP);
 *   none: turned to the eye at home (DOME_TIP), the sphere's middle a little below the plate's (DOME_SINK), and R
 *     such that the edge is `reach` from the plate's middle.
 * So every piece fills the picture: the shape is the sphere's own, the size is not.
 * Returns { R, c, mid (the unit vector, on the plate, of the piece's middle), off (how far behind the plate's
 * middle the sphere's lies, over R: c = −R off mid), edge: [{ u, v, h, x (the unit vector from the sphere's middle),
 * corner? (index, where a corner stands) }] (the edge in turn, no point twice), sides: [[first, last]] (the points
 * of each side in `edge`), corners: [{ u, v, h, order, angle, at (its index in edge) }], bound (nothing of the piece
 * is farther from the plate's middle), area (of the piece on the sphere of radius 1) }.
 */
export function layRound(orders, reach = 1.06, n = 32) {
  const poly = spherePolygon(orders, n);
  if (!poly) return null;
  const K = orders.length, m = poly.mid;
  let a = K === 0 ? [1, 0, 0] : K === 2 ? poly.verts[0] : [poly.verts[1][0] - poly.verts[0][0], poly.verts[1][1] - poly.verts[0][1], poly.verts[1][2] - poly.verts[0][2]];
  const am = dot(a, m);
  a = unit([a[0] - am * m[0], a[1] - am * m[1], a[2] - am * m[2]]);
  const b = cross(m, a);
  // (a, b, m) on the sphere go to (A, B, M) on the plate
  let A = [1, 0, 0], B = [0, 1, 0], M = [0, 0, 1], off = 0;
  if (K === 3) {
    let cosMax = 1;
    for (const side of poly.sides) for (const x of side) cosMax = Math.min(cosMax, dot(x, m));
    off = Math.max(0, cosMax);
  } else {
    const H = homeAxes(), t = K === 0 ? DOME_TIP : -LUNE_DIP;
    M = unit(mix3(Math.cos(t), H.e, Math.sin(t), H.up)); A = H.r; B = cross(M, A);
    if (K === 0) off = DOME_SINK;
  }
  // (the farthest point of the edge from the plate's middle is `reach` away: a corner in the plate's plane, or the
  // hemisphere's whole edge)
  const R = reach / (K === 3 ? Math.sqrt(1 - off * off) : Math.hypot(1, off)), c = [-R * off * M[0], -R * off * M[1], -R * off * M[2]];
  const edge = [], sides = [], corners = [];
  poly.sides.forEach((side, i) => {
    const first = edge.length, last = K === 0 ? side.length : side.length - 1;   // (a side's last point is the next side's first)
    for (let j = 0; j < last; j++) {
      const p = side[j], ka = dot(p, a), kb = dot(p, b), km = dot(p, m);
      const x = unit([ka * A[0] + kb * B[0] + km * M[0], ka * A[1] + kb * B[1] + km * M[1], ka * A[2] + kb * B[2] + km * M[2]]);
      const q = { u: c[0] + R * x[0], v: c[1] + R * x[1], h: c[2] + R * x[2], x };
      if (K > 0 && j === 0) { q.corner = i; corners.push({ u: q.u, v: q.v, h: q.h, order: orders[i], angle: poly.angles[i], at: edge.length }); }
      edge.push(q);
    }
    sides.push([first, edge.length - 1]);
  });
  return { R, c, mid: M, off, edge, sides, corners, bound: reach, area: poly.area };
}

/**
 * A point of the piece: `s` of the way (0 its middle, 1 its edge) along the great circle from the middle to the
 * edge point q of `layRound`. `lay` is what layRound returned, or its { R, c, mid }. Returns { u, v, h, n: [nu,
 * nv, nh] (the sphere's own normal there, outwards) }.
 */
export function roundPoint(lay, q, s) {
  const n = along(lay.mid, q.x, s);
  return { u: lay.c[0] + lay.R * n[0], v: lay.c[1] + lay.R * n[1], h: lay.c[2] + lay.R * n[2], n };
}
