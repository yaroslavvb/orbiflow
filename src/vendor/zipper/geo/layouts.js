// layouts.js — where the sites of a body are and what each cell's outline is.
//
// A layout is { n, Rs, R, sites: [{ site, boundary, toward }] }:
//   n         samples round every rim and every cell outline (even, so an opposite sample exists)
//   Rs        footprint radius of a feature (in the site's chart)
//   boundary  the cell's outline, n world points (see scene.js addCell)
//   toward    Map(other site index -> the rim sample that points at that site); only neighbours are listed
//
// ball(): a sphere cut into the twelve pentagons of a dodecahedron, one site in the middle of each. Neighbouring
// sites are 63.4 degrees apart, and the outline samples of neighbouring cells coincide, so the body has no cracks.

import { sphereSite } from './sites.js';
import { TAU, add, sub, scale, norm, dot, cross, slerp, addScaled, rotate } from './vec.js';

export const SIZES = Object.freeze({
  Rs: 0.5,         // footprint of a feature
  rt: 0.15,        // tube radius
  f: 0.08,         // fillet where a tube flares into the sheet; a tube's hole has radius rt + f
  hole: 0.23,      // a plain hole, and the hole a zipper starts from
  rc: 0.47,        // the collar of a crosscap
  H: 0.36, k: 0.2, // crosscap: the crossing segment runs from H - k to H + k above the sheet
  oval: 0.19,      // half the width of the oval that its rim lies twice round before that is drawn into the segment
  arch: 0.66,      // handle: how far the Bezier handles reach out of the two holes (half as far again on the ball)
});

const PHI = (1 + Math.sqrt(5)) / 2;

/** As the renderer's view opens: the direction from a ball to the eye, and what is up and to the right on the screen. */
export const EYE = norm([0, -Math.cos((55 * Math.PI) / 180), Math.sin((55 * Math.PI) / 180)]), UP = norm(sub([0, 0, 1], scale(EYE, EYE[2]))), RIGHT = [1, 0, 0];

/** The unit vectors V turned together, so that `from` comes to point at `to` (unit vectors too). */
function turnedOnto(V, from, to) {
  const axis = cross(from, to), s = Math.hypot(axis[0], axis[1], axis[2]), ang = Math.atan2(s, dot(from, to));
  if (!(s > 1e-9)) return V;
  const k = scale(axis, 1 / s);
  return V.map((v) => rotate(v, k, ang));
}

/**
 * ball({ R, center, n, aim }): twelve sites round a sphere, n (a multiple of 10) samples to a rim. Site 0 is the
 * one that points at the eye of the renderer's default view, sites 1-5 ring it in counter-clockwise order, 6-10 ring
 * the far side, 11 is opposite. Then the whole is turned: with the middle of the sites `aim` lists to the viewer, and
 * a little below the centre of the view, so that what stands on them is seen from slightly above (a handle shows its
 * arch); with none listed, with the middle of sites 0, 1 and 2. And then by each of `tips`, { axis, angle }.
 */
export function ball({ R = 1, center = [0, 0, 0], n, aim = [], tips = [] }) {
  const K = n / 5, f = EYE;
  let V = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { V.push([0, a, b * PHI]); V.push([a, b * PHI, 0]); V.push([b * PHI, 0, a]); }
  V = V.map(norm);
  V = turnedOnto(V, V[0], f);
  // order: 0 = the eye's, then by angle from it; within a ring counter-clockwise about it
  const ref = norm(sub(V[1], scale(f, dot(V[1], f)))), ref2 = cross(f, ref);
  // angles are read from just before `ref`, so that no vertex sits on the cut (one of the far ring lies exactly opposite
  // `ref`, and the sign of its zero would decide its place: differently in different browsers)
  const key = (v) => { const c = dot(v, f); const ring = c > 0.9 ? 0 : c > 0 ? 1 : c > -0.9 ? 2 : 3; return ring * 10 + ((Math.atan2(dot(v, ref2), dot(v, ref)) + TAU + 0.2) % TAU) / TAU; };
  V = V.slice().sort((a, b) => key(a) - key(b));
  if (aim.length) {
    let m = [0, 0, 0];
    for (const i of aim) m = add(m, V[i]);
    const l = Math.hypot(m[0], m[1], m[2]);
    // where the middle should point: the eye's direction tipped down the screen by `tilt`
    const tilt = 0.14;
    V = turnedOnto(V, l > 0.3 ? scale(m, 1 / l) : V[aim[0]], norm(sub(scale(f, Math.cos(tilt)), scale(UP, Math.sin(tilt)))));
  } else V = turnedOnto(V, norm(add(add(V[0], V[1]), V[2])), f);
  for (const { axis, angle } of tips) V = V.map((v) => rotate(v, axis, angle));
  const adj = (a, b) => Math.abs(dot(V[a], V[b]) - 1 / Math.sqrt(5)) < 1e-6;
  const sites = [];
  for (let v = 0; v < 12; v++) {
    const nb = [];
    for (let w = 0; w < 12; w++) if (w !== v && adj(v, w)) nb.push(w);
    // sort the five neighbours counter-clockwise seen from outside
    const nv = V[v], t0 = norm(sub(V[nb[0]], scale(nv, dot(V[nb[0]], nv)))), t1 = cross(nv, t0);
    nb.sort((a, b) => Math.atan2(dot(V[a], t1), dot(V[a], t0)) - Math.atan2(dot(V[b], t1), dot(V[b], t0)));
    // corner k = the middle of the face (v, nb[k - 1], nb[k]); the edge from corner k to corner k + 1 faces nb[k]
    const corners = nb.map((w, k) => norm(add(add(nv, V[w]), V[nb[(k + 4) % 5]])));
    const site = sphereSite(center, R, nv, corners[0]);
    const boundary = [];
    for (let k = 0; k < 5; k++) {
      const a = corners[k], b = corners[(k + 1) % 5];
      // the same floats from both cells that share this edge: always interpolate from the "smaller" corner
      const flip = a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])));
      for (let m = 0; m < K; m++) {
        const w = m / K, dir = flip ? slerp(b, a, 1 - w) : slerp(a, b, w);
        boundary.push(addScaled(center, m === 0 ? a : dir, R));
      }
    }
    const toward = new Map();
    nb.forEach((w, k) => toward.set(w, k * K + K / 2));
    sites.push({ site, boundary, toward });
  }
  return { n, Rs: SIZES.Rs * R, R, sites };
}
