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

import { TAU, mod, sub, addScaled, dot, len, norm } from './vendor/zipper/geo/vec.js';
import { angleOf } from './vendor/zipper/geo/sites.js';
import { roomFor, spikeDims, SCREEN_RIGHT } from './zipspike.js';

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

/** The place of a corner's sign: beyond its tip, on the line there from its foot. */
const beyond = (foot, tip) => { const v = sub(tip, foot), l = len(v); return l > 1e-6 ? addScaled(tip, v, SIGN_BEYOND / l) : tip; };
/**
 * Where the signs of a mirror's corners stand on a ball of radius 1: [{ dir, far }], as roomFor takes them (zipspike.js).
 *   stretches, corners   as addCrown has them
 *   site, r, turn        the mirror's hole: where it is, its radius along the ball, and where round it the first stretch begins, as a share of a turn
 */
export const signsOf = ({ stretches, corners }, { site, r, turn }) => corners.map(({ at, order }) => {
  const th = TAU * (turn + (at + 1) / stretches), { out, up } = pointOf(order, r), foot = [0, 0, 0], tip = [0, 0, 0], far = r + LIP_OUT + out;
  site.toWorld(r * Math.cos(th), r * Math.sin(th), 0, foot, 0); site.toWorld(far * Math.cos(th), far * Math.sin(th), up, tip, 0);
  const p = sub(beyond(foot, tip), site.c);
  return { dir: norm(p), far: len(p) + 0.05 };               // (a sign is some 12 px across, as a cone point's is)
});

/** A corner that looks a quarter of a turn past a thing is clear of it, and further is no gain. Its sign had better be so far from the middle of any thing, as an angle of the ball. */
const ASIDE = 1 / 4, NEAR = 0.6;
/** The directions that a mirror's first corner is tried in, as shares of a turn from the screen's right, the nearest to it first. */
const TRIED = Array.from({ length: 48 }, (_, i) => ((i % 2 ? 1 : -1) * Math.ceil(i / 2)) / 48);
/**
 * How far a mirror with corners is turned about its hole, as a share of a turn, for them to look where nothing else is and for the ball to be as large as without their
 * signs: a tenth of its size counts as much as a tenth of a turn. Where that leaves a choice the first corner looks to the right, as on the Surface's figure of 3∗2 and of 2∗32.
 *   mirror     { stretches, corners }, as addCrown has them
 *   pictures   those that it stands in: [{ site, r, turn, stand }]: its hole there, as signsOf takes it; stand: the directions, from the ball's middle, in which all else stands
 */
export function turnAside(mirror, pictures) {
  const from = (c) => (c.at + 1) / mirror.stretches;
  /** Where round the hole of a picture the direction d is, from where the first stretch begins. */
  const round = ({ site, turn }, d) => angleOf(site, d) / TAU - turn;
  // (what is on the far side of the ball from a hole is in no corner's way)
  const things = pictures.flatMap((p) => p.stand.filter((d) => dot(d, p.site.n) > -0.2).map((d) => round(p, d))), right = round(pictures.at(-1), SCREEN_RIGHT) - from(mirror.corners[0]);
  let best = 0, most = -Infinity;
  for (const way of TRIED) {
    const by = right + way, signs = pictures.map((p) => signsOf(mirror, { ...p, turn: p.turn + by }));
    const clear = Math.min(ASIDE, ...things.flatMap((t) => mirror.corners.map((c) => { const x = from(c) + by - t; return Math.abs(x - Math.round(x)); })));
    const near = Math.min(NEAR, ...pictures.flatMap((p, i) => signs[i].flatMap(({ dir }) => p.stand.map((d) => Math.acos(Math.max(-1, Math.min(1, dot(d, dir))))))));
    const worth = clear + near - Math.max(...signs.map((s) => roomFor(s))) / roomFor([]);
    if (worth > most + 1e-6) { most = worth; best = by; }
  }
  return best;
}

/**
 * The crown of a mirror as a part of a zipper Scene (vendor/zipper/geo/scene.js).
 *   put, r, turn   the hole it stands on: put(x, y, z, P, q) writes the point z over the place (x, y) about the hole's middle into P[q ..] (geo/sites.js,
 *                  toWorld); r(): its radius now, along the ball; turn(): where round it the mirror's first stretch begins now, as a share of a turn
 *   stretches      how many stretches the mirror has
 *   corners        [{ at, order, color, rgb }], at: the stretch that ends there
 *   grow()         0 (the plain edge of the hole) .. 1
 * -> { ring(j), n: its edge, the mirror's word on it from sample 0 on
 *      points: its corners as they stand in the scene: [{ order, color, foot(), tip(), sign(): where the sign of its order stands }]
 *      grow }
 */
export function addCrown(scene, { put, r, turn = () => 0, stretches, corners, grow = () => 1 }) {
  const per = Math.ceil(144 / stretches), n = stretches * per, base = scene.alloc((ROWS + 1) * n), idx = (i, j) => base + i * n + mod(j, n);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i, j + 1), idx(i + 1, j + 1), idx(i + 1, j));
  scene.onUpdate((P) => {
    const g = grow(), r0 = r(), first = TAU * turn(), own = corners.map((c) => ({ ...pointOf(c.order, r0), where: (TAU * (c.at + 1)) / stretches }));
    for (let j = 0; j < n; j++) {
      // (of two corners that reach here the one that has more of its point here)
      const a = (TAU * j) / n, th = a + first;
      let most = 0, point = { out: 0, up: 0 };
      for (const p of own) { const d = mod(a - p.where, TAU), t = p.at(Math.min(d, TAU - d)); if (t > most) { most = t; point = p; } }
      const out = g * (LIP_OUT + point.out * most), up = g * (LIP_UP + (point.up - LIP_UP) * most);
      for (let i = 0; i <= ROWS; i++) { const u = i / ROWS, far = r0 + out * Math.pow(u, 1.5); put(far * Math.cos(th), far * Math.sin(th), up * u, P, 3 * idx(i, j)); }
    }
  });
  const points = corners.map((c) => {
    const foot = () => scene.point(idx(0, (c.at + 1) * per)), tip = () => scene.point(idx(ROWS, (c.at + 1) * per));
    return { order: c.order, color: c.color, foot, tip, sign: () => beyond(foot(), tip()) };
  });
  scene.addMarkers(() => (grow() > 0.02 ? points.map((p, i) => ({ p: p.tip(), color: corners[i].rgb, size: BEAD * grow(), shape: 'dot' })) : null));
  return { ring: (j) => idx(ROWS, j), n, points, grow };
}
