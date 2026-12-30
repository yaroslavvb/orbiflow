// crosscap.js — a crosscap on a ball: the ring of sheet round a hole whose rim is zipped to itself crosswise, each point to the opposite one.
//
// His note of Tue 29 Dec 2026, 11:35, on f×: "I think the cross handle is not being merged correctly. It needs to switch orientation ... in the
// unfolding of X ... I've had some correct visualizations, but the zip proof, something's missing." Until then the rim rose and shut like a mouth. Its
// two edges met face to face, their arrows against one another, as a sphere is closed; that opposite points had met was to be seen in the last tenth
// alone, and end on. The unfolding of × shows what the step is about (../../../unfold-projective.js), and this is its map on a ring:
//
//   folded   the rim closes, and one half of it swings through the other and makes a loop, so that the two come to lie the same way round an oval,
//            one on the other: the point at the angle a is at 2 a on the oval, and so on the opposite one. The oval stands on the ball, over the hole
//   drawn    the oval shuts into the seam of the finished crosscap
//
// A point of the ring is { t, a }: t, how far it is from the rim (0) to the foot, the circle where the crosscap leaves the ball (1); a, the angle round
// the hole. It is told by x, toward a = 0, where the half of the rim lies that stays outside, by y, both along the ball, and by its height z.
//
//   moment   { folded, drawn }, each 0 .. 1: how far the two have come. Neither: a flat ring about a round hole
//   cap      what capAt gives

import { TAU, mod, addScaled, scale } from './vec.js';
import { SIZES } from './layouts.js';

/** The rim has so many points (the oval half as many), a multiple of the samples of the ball's own rims; and there are so many rings from there to the foot. */
const N = 80, RINGS = 18;
export const CLOSED = Object.freeze({ folded: 1, drawn: 1 });

/**
 * The crosscap at a site of a ball of radius R, zipped from a hole of radius rh. axis: the direction round the site in which its seam is highest; the cleft
 * between its two lobes looks to a = 0, a quarter of a turn before that.
 *   rc: the radius of its foot; the seam stands from H - k to H + k over the ball; oval: half the width of the oval; X, Y: the directions of x and y
 */
export function capAt(site, { axis, rh = SIZES.hole * site.R }) {
  const { R, e1, e2 } = site, c = Math.cos(axis), s = Math.sin(axis);
  return { site, axis, rh, rc: SIZES.rc * R, H: SIZES.H * R, k: SIZES.k * R, oval: SIZES.oval * R, X: addScaled(scale(e1, s), e2, -c), Y: addScaled(scale(e1, c), e2, s) };
}

/**
 * What the points of a ring have in common: how far from the middle it lies (far), how far it is drawn round the oval (round), and its height: up, and more or less by the angle, as the oval is (tall) and as the seam is (seam).
 * It leaves the ball without an edge, and its top is flat enough for the oval to bend more than that does: or the far half of the sheet would stand out beside the oval, with its inside to the eye.
 */
function ringOf({ rh, rc, H, k, oval }, t, { folded, drawn }) {
  const on = folded * (1 - t * t) ** 2 * (1 + 1.2 * t * t);
  return { far: (1 - folded) * rh * (1 - t) + rc * t, round: on * (1 - drawn) * oval, up: on * H, tall: on * (1 - drawn) * k, seam: on * drawn * k };
}
/** The seam's height by the cosine of a, 1 to -1. It stays high over a wide fan of angles, so that the two lobes are full and the cleft between them is narrow, as in the book's drawing. */
const high = (c) => 1 - 2 * Math.pow(Math.abs(c), 3.2);

/** The point of a ring at the angle whose cosine is c, whose sine is s and whose high(c) is h, into P[q .. q + 2]. (sites.js, toWorld, written out) */
function put({ site, X, Y }, ring, c, s, h, P, q) {
  const x = ring.far * c, y = (ring.far + 2 * ring.round * c) * s, z = ring.up + ring.tall * (1 - 2 * c * c) + ring.seam * h;
  const rho = Math.sqrt(x * x + y * y), a = rho / site.R, r = site.R + z, co = r * Math.cos(a), k = rho > 1e-12 ? (r * Math.sin(a)) / rho : r / site.R, o = site.c, n = site.n;
  P[q] = o[0] + co * n[0] + k * (x * X[0] + y * Y[0]);
  P[q + 1] = o[1] + co * n[1] + k * (x * X[1] + y * Y[1]);
  P[q + 2] = o[2] + co * n[2] + k * (x * X[2] + y * Y[2]);
}
/** The point (t, a) of the crosscap at this moment, into P[q .. q + 2]. Past the rim, t < 0, the sheet goes on as it does once it is shut. */
export function putOnCap(cap, t, a, moment, P, q) { const c = Math.cos(a); put(cap, ringOf(cap, t, moment), c, Math.sin(a), high(c), P, q); }

/**
 * The sheet of a crosscap, from its rim to its foot, where it is sewn to the rim that a cell has there (scene.js, addCell): n samples, from the site's first
 * axis on. now() -> { cap, moment }. -> { ring, n }: its rim, and then its seam, and how many samples that has, from the same direction on
 */
export function addCrosscap(scene, { n, rim, now }) {
  const per = N / n, half = per >> 1, base = scene.alloc(RINGS * N), idx = (i, j) => base + i * N + mod(j, N), cs = new Float64Array(3 * N);
  for (let i = 0; i + 1 < RINGS; i++) for (let j = 0; j < N; j++) scene.quad(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1));
  // (from the last ring to the foot, which has fewer samples)
  for (let c = 0; c < n; c++) {
    const at = (k) => idx(RINGS - 1, c * per + k), foot = rim(c), next = rim(mod(c + 1, n));
    for (let k = 0; k < per; k++) scene.tri(at(k), k < half ? foot : next, at(k + 1));
    scene.tri(at(half), foot, next);
  }
  scene.onUpdate((P) => {
    const { cap, moment } = now();
    for (let j = 0; j < N; j++) { const a = (TAU * j) / N - cap.axis + TAU / 4, c = Math.cos(a); cs[3 * j] = c; cs[3 * j + 1] = Math.sin(a); cs[3 * j + 2] = high(c); }
    for (let i = 0; i < RINGS; i++) { const ring = ringOf(cap, i / RINGS, moment); for (let j = 0; j < N; j++) put(cap, ring, cs[3 * j], cs[3 * j + 1], cs[3 * j + 2], P, 3 * (base + i * N + j)); }
  });
  return { ring: (j) => idx(0, j), n: N };
}

/**
 * The rim, and then the seam, for the lines that run on it: more points than the sheet has there, or the oval is seen to be made of straight pieces ("the lines are quite angular, so I should use curve": his note of
 * Sun 13 Dec 2026, 12:28, on ×). In the order of the sheet's own, and asked as a scene is: { point(i), n }
 */
export function rimOf(cap, moment, n = 240) {
  const P = new Float64Array(3 * n), ring = ringOf(cap, 0, moment);
  for (let i = 0; i < n; i++) { const a = (TAU * i) / n - cap.axis + TAU / 4, c = Math.cos(a); put(cap, ring, c, Math.sin(a), high(c), P, 3 * i); }
  return { point: (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], n };
}

/**
 * Where the sheet passes through itself, from the rim inward, as a line; null: nowhere yet. Its two halves are mirror images, a and -a, so they meet where y is
 * 0 beside the middle line, at cos a = -far / (2 round). That begins at the rim, across from a = 0, as soon as the hole is narrower than its oval. Once the oval
 * has shut they touch along the whole seam, and that is the line: from its highest point to its lowest, as it comes to lie in the moments before.
 */
export function crossingOf(cap, moment, parts = 24) {
  const beyond = (t) => { const g = ringOf(cap, t, moment); return g.far - 2 * g.round; }, shut = moment.folded === 1 && moment.drawn === 1;
  if (!shut && !(beyond(0) < 0)) return null;
  let end = 0, past = shut ? 0 : 1;
  for (let k = 0; k < 30; k++) { const mid = (end + past) / 2; if (beyond(mid) < 0) end = mid; else past = mid; }
  const line = new Float32Array(3 * (parts + 1));
  for (let i = 0; i <= parts; i++) { const g = ringOf(cap, (end * i) / parts, moment), c = shut ? -i / parts : Math.max(-1, -g.far / (2 * g.round)); put(cap, g, c, Math.sqrt(1 - c * c), high(c), line, 3 * i); }
  return line;
}
