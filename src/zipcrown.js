// zipcrown.js — the corners of a mirror on Zip it up's ball: its rim stands up as a crown, with a point at each. Pure: no DOM.
//
// His note of Wed 23 Dec 2026, 12:38, on ∗22∗ (n-1223-123827): "if I do the zip it up, the cones are missing". The surface has
// no cone point: what was missing are the corners of its mirror, which the Surface's own figure shows as points of the rim, each
// with a bead in its colour and the sign of its order (rim.js, cupOf; gl3-mesh.js, emitCrown). A zipped mirror was a plain round
// hole here, whatever corners it had.
//
// The crown is a cup, as the figure's is, that stands on the hole's edge. It leans out from the hole further than the figure's
// does: here the eye looks into the hole, where the figure's cup is seen from the side, and an upright point would be seen from
// its tip. From above its edge is a drop, or a lemon, as the figure's plates are: round the hole, and straight from there out to
// each corner. From the hole to its tip a corner is as long as the spike of a cone point of its order is high (zipspike.js).

import { TAU, mod, sub, addScaled, len } from './vendor/zipper/geo/vec.js';
import { spikeDims } from './zipspike.js';

/** On a ball of radius 1. Between two corners the edge stands so high over it, and leans so far out: a lip. */
const LIP_UP = 0.05, LIP_OUT = 0.025;
/** How far a corner is from the hole's middle: so much further than where lines at the corner's own angle, pi / order, touch the hole, and so far out from its edge at the most. */
const OUT_MORE = 0.06, OUT_MOST = 0.33;
/** A corner at infinity is a longer point, and a thin one: how far out it is, and half its foot, as an angle round the hole. */
const FAR_OUT = 0.46, FAR_HALF = 0.55;
/** The sign of a corner stands so far beyond its point, clear of the bead. */
const SIGN_BEYOND = 0.11;
/** The bead on a corner, px across: no more, or on a phone, whose ball is 250 px wide, it lies on the sign. */
const BEAD = 13;
const ROWS = 7;

/** The point of a corner of that order on a hole of radius r: { out, up, at(d): how much of the two is there at the angle d round the hole from the corner, 0 .. 1 }. */
function pointOf(order, r) {
  const long = spikeDims(order, 1).h, upFor = (out) => Math.sqrt(long * long - out * out);
  if (order === Infinity) return { out: FAR_OUT, up: upFor(FAR_OUT), at: (d) => Math.pow(Math.max(0, 1 - d / FAR_HALF), 2) };
  const far = Math.min(r / Math.sin(Math.PI / (2 * order)) + OUT_MORE, r + OUT_MOST), half = Math.acos(r / far);      // (half: where the straight sides touch the hole)
  return { out: far - r, up: upFor(far - r), at: (d) => (d < half ? (r / Math.cos(half - d) - r) / (far - r) : 0) };
}

/**
 * The crown of a mirror as a part of a zipper Scene (vendor/zipper/geo/scene.js).
 *   put, r, turn   the hole it stands on: put(x, y, z, P, q) writes the point z over the place (x, y) about the hole's middle into P[q ..] (geo/sites.js,
 *                  toWorld); r(): its radius now, along the ball; turn: where round it the mirror's first stretch begins, as a share of a turn
 *   stretches      how many stretches the mirror has
 *   corners        [{ at, order, color, rgb }], at: the stretch that ends there
 *   grow()         0 (the plain edge of the hole) .. 1
 * -> { ring(j), n: its edge, the mirror's word on it from sample 0 on
 *      points: its corners as they stand in the scene: [{ order, color, foot(), tip(), sign(): where the sign of its order stands }]
 *      grow }
 */
export function addCrown(scene, { put, r, turn = 0, stretches, corners, grow = () => 1 }) {
  const per = Math.ceil(144 / stretches), n = stretches * per, base = scene.alloc((ROWS + 1) * n), idx = (i, j) => base + i * n + mod(j, n);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i, j + 1), idx(i + 1, j + 1), idx(i + 1, j));
  scene.onUpdate((P) => {
    const g = grow(), r0 = r(), own = corners.map((c) => ({ ...pointOf(c.order, r0), where: (TAU * (c.at + 1)) / stretches }));
    for (let j = 0; j < n; j++) {
      // (of two corners that reach here the one that has more of its point here)
      const a = (TAU * j) / n, th = a + TAU * turn;
      let most = 0, point = { out: 0, up: 0 };
      for (const p of own) { const d = mod(a - p.where, TAU), t = p.at(Math.min(d, TAU - d)); if (t > most) { most = t; point = p; } }
      const out = g * (LIP_OUT + point.out * most), up = g * (LIP_UP + (point.up - LIP_UP) * most);
      for (let i = 0; i <= ROWS; i++) { const u = i / ROWS, far = r0 + out * Math.pow(u, 1.5); put(far * Math.cos(th), far * Math.sin(th), up * u, P, 3 * idx(i, j)); }
    }
  });
  const points = corners.map((c) => {
    const foot = () => scene.point(idx(0, (c.at + 1) * per)), tip = () => scene.point(idx(ROWS, (c.at + 1) * per));
    return { order: c.order, color: c.color, foot, tip, sign() { const p = foot(), q = tip(), v = sub(q, p), l = len(v); return l > 1e-6 ? addScaled(q, v, SIGN_BEYOND / l) : q; } };
  });
  scene.addMarkers(() => (grow() > 0.02 ? points.map((p, i) => ({ p: p.tip(), color: corners[i].rgb, size: BEAD * grow(), shape: 'dot' })) : null));
  return { ring: (j) => idx(ROWS, j), n, points, grow };
}
