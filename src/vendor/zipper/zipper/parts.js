// parts.js — the moving pieces of the Zip it up tab, each built on the Scene of geo/scene.js.
//
//   addCornerPoly   a flat polygon given by its corners (which may move): the pieces before any self-zip
//   addInflate      Figure 8.1: a polygon is a disc is a sphere with a hole. The flat piece bulges into a dome,
//                   closes round a ball and rolls over until its rim, now the rim of a small hole, faces you
//   addPurse        a hole whose two zips are mirror images closes like a purse
//   addLoop         what a zip leaves over of a hole's rim, on the rim of a small round hole of its own (the "gaps" of
//                   Figures 8.6, 8.7 and 8.9)

import { addCell } from '../geo/scene.js';
import { TAU, mod, cross, rotate, smooth } from '../geo/vec.js';
import { wordLines } from './draw.js';

/**
 * How many short sides the round disc of a patch with one or two edges is drawn with. There were 24, and one saw
 * them: his note of Sun 13 Dec 2026, 12:28, on ×: "the lines are quite angular, so I should use curve instead of
 * piecewise lines". On his iPad a side of the 24 bent away from the circle by two and a half CSS px; one of the 120
 * by a tenth of one.
 */
export const ROUND_SIDES = 120;

/** Corners of the flat picture of a word of m edges: a regular m-gon, edge 0 on top, listed clockwise. */
export function regularCorners(m, R) {
  if (m >= 3) return { pts: Array.from({ length: m }, (_, i) => { const a = Math.PI / 2 + Math.PI / m - (TAU * i) / m; return [R * Math.cos(a), R * Math.sin(a)]; }), per: 1 };
  const C = ROUND_SIDES, per = C / m;     // one or two edges: a round disc
  return { pts: Array.from({ length: C }, (_, i) => { const a = Math.PI / 2 + Math.PI / Math.max(m, 1) - (TAU * i) / C; return [0.8 * R * Math.cos(a), 0.8 * R * Math.sin(a)]; }), per };
}

/** A disc of `rings` rings of n samples round ring 0, all of whose samples lie in one place. -> the vertex of ring i's sample j. */
function addDisc(scene, rings, n) {
  const base = scene.alloc((rings + 1) * n), idx = (i, j) => base + i * n + mod(j, n);
  for (let i = 0; i < rings; i++) for (let j = 0; j < n; j++) {
    const a = idx(i, j), b = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1);
    scene.tri(a, c, b); scene.tri(a, d, c);            // samples run clockwise: wound so the front is on top
  }
  return idx;
}

/**
 * A flat polygon in the plane of `site`. corners() -> array of [x, y] (closed, clockwise seen from the front);
 * K samples along each side; hub() -> [x, y], the point the fan is drawn from (the corners must be visible from it).
 * Word edge k of m lies on fractions [k / m, (k + 1) / m] of the ring.
 */
export function addCornerPoly(scene, { site, corners, K, hub = () => [0, 0] }) {
  const rings = 3, C = corners().length, n = C * K, idx = addDisc(scene, rings, n);
  scene.onUpdate((P) => {
    const cs = corners(), h = hub();
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j / K), t = (j % K) / K, p = cs[i], q = cs[(i + 1) % C];
      const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
      for (let r = 0; r <= rings; r++) { const w = r / rings; site.toWorld(h[0] + (x - h[0]) * w, h[1] + (y - h[1]) * w, 0, P, 3 * idx(r, j)); }
    }
  });
  return { n, ring: (j) => idx(rings, j) };
}

/**
 * Figure 8.1 as a motion. progress() 0: the flat m-gon of radius R at `center`; 1: the ball of radius R at
 * `center` with a hole of chart radius rh at the site (frame n0, e1, e2), its rim sample f * n exactly where the
 * ball's hole rim sample is. In between: caps of spheres, the pole turning from "up" to the far side of the ball.
 */
export function addInflate(scene, { center, R, m, n0, e1, e2, rh, progress }) {
  const n = m * Math.ceil(120 / m), rings = 30, idx = addDisc(scene, rings, n);      // (a sample at every corner)
  const p1 = [-n0[0], -n0[1], -n0[2]], Z = [0, 0, 1];
  let axis = cross(Z, p1);
  const sA = Math.hypot(axis[0], axis[1], axis[2]), theta = Math.atan2(sA, p1[2]);
  axis = sA > 1e-6 ? [axis[0] / sA, axis[1] / sA, axis[2] / sA] : [1, 0, 0];
  const t10 = rotate(e1, axis, -theta), t20 = rotate(e2, axis, -theta), psi1 = Math.atan2(t10[1], t10[0]);
  // the flat outline, sampled by fraction of the word
  const { pts } = regularCorners(m, R), C = pts.length, K = n / C;
  const flat = [];
  let mean = 0;
  for (let j = 0; j < n; j++) {
    const x = j / K, i = Math.floor(x + 1e-9), t = x - i, p = pts[i % C], q = pts[(i + 1) % C];
    const px = p[0] + (q[0] - p[0]) * t, py = p[1] + (q[1] - p[1]) * t, rad = Math.hypot(px, py);
    let az0 = psi1 - Math.atan2(py, px);                   // azimuth about the pole, in the pole's own frame
    const az1 = (TAU * j) / n;
    az0 -= TAU * Math.round((az0 - az1) / TAU);            // the nearest turn
    flat.push({ rad, az0, az1 });
    mean += rad / n;
  }
  // all samples must swing the same way round: keep az0 - az1 continuous along the ring
  for (let j = 1; j < n; j++) { const d = (flat[j].az0 - flat[j].az1) - (flat[j - 1].az0 - flat[j - 1].az1); flat[j].az0 -= TAU * Math.round(d / TAU); }
  const alpha1 = Math.PI - rh / R;
  scene.onUpdate((P) => {
    const s = smooth(Math.min(1, Math.max(0, progress())));
    const alpha = Math.max(1e-4, alpha1 * s), Lbar = mean + (R * alpha1 - mean) * s, rs = Lbar / alpha;
    const p = rotate(Z, axis, theta * s), t1 = rotate(t10, axis, theta * s), t2 = rotate(t20, axis, theta * s);
    const Q = [center[0] + s * R * p[0], center[1] + s * R * p[1], center[2] + s * R * p[2]];
    for (let j = 0; j < n; j++) {
      const F = flat[j], Lj = F.rad + (R * alpha1 - F.rad) * s, az = F.az0 + (F.az1 - F.az0) * s, ca = Math.cos(az), sa = Math.sin(az);
      const dx = ca * t1[0] + sa * t2[0], dy = ca * t1[1] + sa * t2[1], dz = ca * t1[2] + sa * t2[2];
      for (let i = 0; i <= rings; i++) {
        const phi = ((i / rings) * Lj) / rs, lat = rs * Math.sin(phi), drop = rs * (1 - Math.cos(phi)), q = 3 * idx(i, j);
        P[q] = Q[0] + lat * dx - drop * p[0]; P[q + 1] = Q[1] + lat * dy - drop * p[1]; P[q + 2] = Q[2] + lat * dz - drop * p[2];
      }
    }
  });
  return { n, ring: (j) => idx(rings, j) };
}

/**
 * The purse: the round hole of radius r at the site s, whose two halves are zipped to one another like a mouth: it shuts onto its own
 * diameter in the direction `axis`. -> its rim, n samples
 */
export function addPurse(scene, L, s, { r, axis, progress }) {
  const { site, boundary } = L.sites[s], ca = Math.cos(axis), sa = Math.sin(axis);
  return addCell(scene, {
    site, boundary, Rs: L.Rs, ni: 6,
    hole: (j, th, out) => {
      const x = r * Math.cos(th - axis), y = r * Math.sin(th - axis) * (1 - smooth(progress()));
      out[0] = x * ca - y * sa; out[1] = x * sa + y * ca;
    },
  }).rim;
}

/**
 * A loop: the small round hole that a stretch of the word has to itself, cut into whatever sheet is under it (../geo/charts.js). at(): where it
 * is now, { p, size, rim }; edges(hole): the stretch on its rim, as draw.js lays it; opts: wordLines'. crown(hole) -> the edge that the word runs on
 * in place of the rim, if more stands on the hole (view.js, drawBallStatic); hole(): as at() has it now
 */
export function addLoop(scene, at, edges, opts, crown = null) {
  let hole = null;
  scene.onUpdate(() => { hole = at(); });
  const edge = crown && crown(() => hole);
  scene.addCut(() => (edge ? { ...hole, size: 0.99 * hole.size } : hole));      // (a hair inside the foot of what stands on it: no gap shows between the two)
  scene.addLines((sc) => (edge ? wordLines(sc, edge.ring, edge.n, edges(hole), opts) : wordLines({ point: (i) => hole.rim[i] }, (j) => j, hole.rim.length, edges(hole), opts)));
}
