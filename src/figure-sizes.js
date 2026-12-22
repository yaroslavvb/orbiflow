// figure-sizes.js — how large each thing of the figure is: a ball by the number of its ends, the bell of a neck, the
// spike of a cone point, the mouth of a cross-cap, the way from one ball to the next. Numbers alone.

import { HOME_EYE } from './round-plate.js';
import { clamp } from './gl-math.js';

export const Q2 = 0.5, GAP = 0.17;
export const TAU = 2 * Math.PI, DEG = Math.PI / 180;

/** The least room between two feet on a ball; between a foot and a loop about to pinch, inside it and outside. */
export const PAD = 5 * DEG, CAP_IN = 3 * DEG, CAP_OUT = 5 * DEG;
/** The loop that pinches is a circle this far from its middle at most (so that the part inside is the smaller one). */
export const ALPHA_MAX = 86 * DEG;

export const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const keyOf = (e) => {
  if (e.f !== undefined) return 'f' + e.f;
  if (e.c !== undefined) return 'c' + e.c + (e.s === 0 ? '-' : e.s === 1 ? '+' : '');
  if (e.x !== undefined) return 'x' + e.x;
  if (e.cross !== undefined) return 'x' + e.cross;
  if (e.key !== undefined) return String(e.key);
  return 'e';
};

/** The pillow of 22∞ (figure.js buildTubePose, and gl3-mesh.js emitTube): where its seam stands along the tube (of halfH) and how far
 *  it reaches to either side (of waistR); a corner's point: how long, which way it leans (along the tube, across it),
 *  how far round the corner the pillow is drawn out with it, and how far from the point its colour is told. */
export const PILLOW_SEAM_AT = 0.85, PILLOW_SEAM_HALF = 0.92;
export const EAR_LEN = 0.2, EAR_DIR = Object.freeze([0.6, 0.8]);
export const EAR_REACH = 0.36, EAR_TINT = 0.34;
export const bodyR = (k) => (k < 3 ? 0.94 : k <= 10 ? 0.64 + 0.1 * k : 1.64 + 0.18 * (k - 10));
export const rhoOf = (len) => clamp(0.19 + 0.042 * len, 0.2, 0.5);
/**
 * An open funnel's bell: ff on one side of its waist, a surface of revolution of constant curvature -1 whose waist has
 * the radius `a` (its cuff is 2 pi a long). Space holds it as far as sinh(rho) = 1 / a, where its lip lies flat: the
 * shorter the cuff, the thinner the waist and the longer the bell. { rings, len, wide }, in shares of the waist's
 * radius. `close`: the rings closer and closer towards the lip, where the bell turns fastest.
 */
export function bellOf(a, m = 20, close = false) {
  const top = Math.asinh(1 / a), rings = [], w = (t) => Math.sqrt(Math.max(0, 1 - (a * Math.sinh(t)) ** 2)), at = (i) => (close ? top * Math.sin((Math.PI * i) / (2 * m)) : (top * i) / m);
  let A = 0;
  for (let i = 0; i <= m; i++) {
    const rho = at(i);
    // (the way along the axis: the integral of w, by Simpson's rule over eight parts of each step)
    if (i) { const r0 = at(i - 1), h = (rho - r0) / 8; let s = w(r0) + w(rho); for (let j = 1; j < 8; j++) s += (j % 2 ? 4 : 2) * w(r0 + j * h); A += (s * h) / 3; }
    rings.push({ A: A / a, B: Math.cosh(rho), nA: -a * Math.sinh(rho), nB: w(rho) });
  }
  return { rings, len: A / a, wide: Math.cosh(top) };
}
/** The bell a ball's rim wears, whatever its size, and a tube's that has a body below it (f∗23). */
export const BELL_A = 0.62, BELL = bellOf(BELL_A);
/**
 * A surface that is all funnel and nothing else (ff, its two ends; f∗, the one half of it) is drawn as itself, at the
 * length of its own cuff. His note of Fri 11 Dec 2026, 22:59: "on the FF surface is kind of weird looking": it was a
 * spool, as wide as it is high and the same at every Length, seen edge on, its lips paled to the gray of something that
 * is cut off. It fills the same room at every length (TUBE_REACH, from its middle), and stands leaned towards the eye
 * at home (TUBE_LEAN: rim.js, tubePlace), so that one sees into its mouth.
 */
export const TUBE_REACH = 1.55;
export const TUBE_LEAN = 20 * DEG;
export const TUBE_ROOM = 0.22;                                                            // (round it, for its ends' names)
export const cuffA = (len) => clamp(len / TAU, 0.04, 1.4);
/** A bell on a body that reaches `down` below its waist (of radius r): the height on its axis that is in the middle of the
 *  picture at home, where both its ends are seen as rings, and how far the figure reaches from there. */
export function bellMid(bell, r, down) {
  const lip = r * bell.wide, top = r * bell.len, z = Math.min(top, (top - down) / 2 + ((lip - r) / 2) * Math.tan(TUBE_LEAN + HOME_EYE.el));
  return { z, reach: Math.max(Math.hypot(lip, top - z), Math.hypot(r, down + z)) };
}
/** A cone point's spike on a ball of radius R: its foot's angular radius and its height (the tip is the cone of angle 2 pi / order). */
export function spikeOf(order, R) {
  // Cusp (order === Infinity): open pseudosphere horn rather than a closed cone tip.
  // Cap world foot growth above R = 1.64 (matching neckOf/crossOf) so 18..48-cone balls keep clean sphere surface between spikes.
  const Rs = R <= 1.64 + 1e-9 ? R : 1.64 + 0.28 * (R - 1.64);
  if (order === Infinity) return { th0: (0.17 * Rs) / R, h: 1.02 * Rs, cusp: true };
  const slope = Math.sqrt(order * order - 1), hmax = 0.62 * Rs, r0 = Math.min(0.26 * Rs, (1.5 * hmax) / slope);
  return { th0: r0 / R, h: (r0 * slope) / 1.5 };
}
/** An open neck of radius rho on a ball of radius R, the cut standing open: where its rim and its foot are. */
export function neckOf(rho, R) {
  const x = R <= 1.64 + 1e-9 ? Math.sqrt(R * R + Q2) : R + 0.146;
  const flare = R <= 1.04 + 1e-9 ? 0.3 * R : Math.max(0.16, 0.3 * 1.04 * (1.04 / R) * (1.04 / R));
  const rb = Math.min(0.93 * R, rho + flare), zb = Math.sqrt(R * R - rb * rb);
  return { x, zb, thB: Math.acos(zb / R), delta: x - zb };
}
/** A crosscap cap of waist radius rho on a ball of radius R: its hole foot and pinched dome proportions. */
export function crossOf(rho, R) {
  const flare = R <= 1.64 + 1e-9 ? 0.16 * R : Math.max(0.12, 0.16 * 1.64 * (1.64 / R) * (1.64 / R));
  const rc = Math.min(0.88 * R, rho + flare), zb = Math.sqrt(Math.max(0, R * R - rc * rc));
  const thC = Math.acos(clamp(zb / R, -1, 1));
  return { rc, zb, thC, H: 0.95 * rc, k: 0.56 * rc };
}
export const isCrossEnd = (e, cuts) => e.kind === 'cross' || e.x !== undefined || e.cross !== undefined || (e.c !== undefined && cuts[e.c] && !!cuts[e.c].cross);
/** The order of the cone point at an end, and the radius of a crosscap's waist: its cut's, or by its own length. */
export const orderAt = (view, e) => (view.orders && view.orders[e.f]) || e.order || 2;
export const crossRho = (cuts, e) => (e.c !== undefined && cuts[e.c] ? cuts[e.c].rho : (e.rho || rhoOf(e.len ?? 2.4)));
export const footOf = (view, cuts, R, e) => {
  if (e.f !== undefined) return spikeOf(orderAt(view, e), R).th0;
  if (isCrossEnd(e, cuts)) return crossOf(crossRho(cuts, e), R).thC;
  return neckOf(cuts[e.c] ? cuts[e.c].rho : 0.3, R).thB;
};
