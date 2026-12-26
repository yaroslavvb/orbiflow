// pants.js — one pair of pants as two copies of a (generalized) right-angled hexagon, in a standard position.
//
// An END of a pair of pants is a cone point of order p (a corner of the hexagon with angle pi / p) or a cuff of
// length L (a side of the hexagon of length L / 2). The three SEAMS w0, w1, w2 are the hexagon's other sides: seam i
// joins the two ends other than i, and is the shortest arc between them. With c_i = cos(pi / p) or cosh(L / 2), the
// three seam lines have <w_j, w_k> = -c_i (outward normals), and that is all there is to it: the hexagon is the
// "triangle" of three lines whose corners are real (a cone point) or lie beyond infinity (a cuff, their common
// perpendicular). Two cone points of order 2 give a hexagon squeezed onto a segment (the cuff runs along it, through
// both points): the formulas hold, and it is built like any other; `flat` marks it. Its cuff frame K_j then sits AT
// the cone point of end j+2, and the half turn gen[j+2] turns it round on the spot.
//
// An end may also be a CUSP, a cone point of order infinity: see isCusp.
//
// Standard position: seam 2 lies on the x axis, end 0 at x = -d / 2, end 1 at x = +d / 2, the hexagon above the
// axis, so the ends 0, 1, 2 come counter-clockwise. For a cuff end i the hexagon's side runs from its IN-foot a_i
// (where seam i+1 arrives) to its OUT-foot b_i (where seam i+2 leaves), the hexagon on its left; K_i is the frame
// at a_i heading to b_i.
//
//   hexagon(ends, exact) -> { ends, w: [3 normals], refl: [3 mirrors], gen: [3 motions], end: [3 { kind, order | len, P | (K, a, b, n) }],
//                      verts, sides, centre, radius, area, flat }
//   glue(hexA, i, hexB, j, tw) -> the motion that carries B's standard position next to A's, across A's cuff i

import { TAU, mdot, mcross, unitPt, neg, mul, mulAll, apply, inv, rot, tx, reflect, ROT_PI, frameToward, posOf, leftOf, pointOn, dist, meet, commonPerp, footOn, horoFoot, horoFrame, lineThrough, ORIGIN } from './hyp.js';

export const isCone = (e) => e.cone !== undefined;
/**
 * A CUSP: a cone point of order infinity (his ask, Tue 1 Dec 2026, after Chaim Goodman-Strauss suggested in that
 * day's call to allow infinity as a symbol: the cone of angle 0, whose tip is infinitely far away, and otherwise a
 * feature like any other). The two seams that meet at it are asymptotic: with c = 1 everything above holds, the corner is an
 * ideal point. What a length to a cusp means is a length to its HOROCYCLE of length 1 (hexagon: an arc of 1/2):
 * the null vector X = 2 mcross(w_j, w_k) has that horocycle as { x : -<x, X> = 1 }. The seam opposite the cusp
 * touches the horocycle that is c_j + c_k times as long, and c_j + c_k is 1/2 at least (23∞) and 1 at least when
 * the pair of pants has a cuff: so the horoball of length 1 lies inside its pair of pants, whatever the shape.
 */
export const isCusp = (e) => e.cone === Infinity;
/** How deep, beyond its horocycle of length 1, a hexagon with a cusp is cut off for measuring (the horocycle of length 1/2). */
const CUSP_TRIM = Math.LN2;
const cOf = (e) => (isCone(e) ? (isCusp(e) ? 1 : Math.cos(Math.PI / e.cone)) : Math.cosh(e.cuff / 2));
const sOf = (e) => (isCone(e) ? (isCusp(e) ? 1 : Math.sin(Math.PI / e.cone)) : Math.sinh(e.cuff / 2));

/**
 * The length of the seam between two ends of a pair of pants whose third end is `third`. To a cusp: up to its
 * horocycle of length 1. (One formula holds for every kind of end: e^d = m / (s0 s1) with m + k / m = 2 g,
 * g = c2 + c0 c1, k = (1 - c0^2)(1 - c1^2), s = 1 for a cusp; with a cusp k = 0.)
 */
export function seamLength(e0, e1, third) {
  if (isCusp(e0) || isCusp(e1)) return Math.log((2 * (cOf(e0) * cOf(e1) + cOf(third))) / (sOf(e0) * sOf(e1)));
  const g = (cOf(e0) * cOf(e1) + cOf(third)) / (sOf(e0) * sOf(e1));
  return isCone(e0) === isCone(e1) ? Math.acosh(Math.max(1, g)) : Math.asinh(g);
}
/** The third end's cosh (or cos) when two ends stand d apart along their seam. More than 1: a cuff of length 2 acosh. */
export function thirdFrom(e0, e1, d) {
  if (isCusp(e0) || isCusp(e1)) return (sOf(e0) * sOf(e1) * Math.exp(d)) / 2 - cOf(e0) * cOf(e1);
  const g = isCone(e0) === isCone(e1) ? Math.cosh(d) : Math.sinh(d);
  return g * sOf(e0) * sOf(e1) - cOf(e0) * cOf(e1);
}
/** Is there a hyperbolic pair of pants with these ends? (Three cone points must have angle sum below pi.) */
export function exists(ends) {
  const c = ends.map(cOf);
  return 1 - c[0] * c[0] - c[1] * c[1] - c[2] * c[2] - 2 * c[0] * c[1] * c[2] < -1e-12;
}

/**
 * exact: its third end is gone to along seam 0. Found from the two seams alone, as their common perpendicular, it is right to nine places and no more where they run on beside each other for 6 and
 * farther. Everything that is told from it, from tile to tile, is then as far off, and more with every step: see tree.js, LONG.
 */
export function hexagon(ends, exact = false) {
  const [e0, e1, e2] = ends;
  const d = seamLength(e0, e1, e2);
  const end = [null, null, null], w = [null, null, [0, -1, 0]];
  let along = null;
  // end 0, at x = -d / 2, and seam 1 leaving it: the hexagon lies on the right of that heading
  // (a cusp: the ideal point at that end of the x axis; its horocycle of length 1 crosses the axis at -d / 2)
  if (isCusp(e0)) { const b = Math.exp(d / 2) / 2; w[1] = [-b, 1, b]; }
  else {
    let S;
    if (isCone(e0)) { S = mul(tx(-d / 2), rot(Math.PI / e0.cone)); end[0] = { kind: 'cone', order: e0.cone, P: apply(tx(-d / 2), ORIGIN) }; }
    else {
      const up = mulAll(tx(-d / 2), rot(Math.PI / 2), tx(e0.cuff / 2));
      S = mul(up, rot(-Math.PI / 2));
      end[0] = cuffEnd(e0.cuff, mul(up, ROT_PI));
    }
    w[1] = leftOf(S);
  }
  // end 1, at x = +d / 2, and seam 0 leaving it: the hexagon lies on the left of that heading
  if (isCusp(e1)) { const a = Math.exp(d / 2) / 2; w[0] = [a, 1, a]; }
  else {
    let S;
    if (isCone(e1)) { S = mul(tx(d / 2), rot(Math.PI - Math.PI / e1.cone)); end[1] = { kind: 'cone', order: e1.cone, P: apply(tx(d / 2), ORIGIN) }; }
    else {
      const K = mul(tx(d / 2), rot(Math.PI / 2));
      S = mulAll(K, tx(e1.cuff / 2), rot(Math.PI / 2));
      end[1] = cuffEnd(e1.cuff, K);
    }
    w[0] = neg(leftOf(S)); along = S;
  }
  // end 2: where seams 0 and 1 meet, or their common perpendicular
  if (isCusp(e2)) { /* below, with the other cusps */ }
  else if (isCone(e2)) end[2] = { kind: 'cone', order: e2.cone, P: meet(w[0], w[1]) };
  else if (exact && along) end[2] = cuffEnd(e2.cuff, mulAll(along, tx(seamLength(e1, e2, e0)), rot(Math.PI / 2)));
  else {
    const n = commonPerp(w[0], w[1]), a = unitPt(mcross(w[0], n)), b = unitPt(mcross(w[1], n));
    end[2] = cuffEnd(e2.cuff, frameToward(a, b));
  }
  // the cusps: each an ideal point with its horocycle of length 1, which the hexagon holds an arc of, from the
  // in-foot a (on the seam that arrives) to the out-foot b (on the seam that leaves), half a unit long
  for (let i = 0; i < 3; i++) {
    if (!isCusp(ends[i])) continue;
    const win = w[(i + 1) % 3], wout = w[(i + 2) % 3];
    let X = mcross(win, wout);
    if (X[2] < 0) X = neg(X);
    X = [2 * X[0], 2 * X[1], 2 * X[2]];
    const a = horoFoot(footOn(ORIGIN, win), X), b = horoFoot(footOn(ORIGIN, wout), X), K = horoFrame(a, X);
    // (and the same two seams' points on the horocycle half as long, CUSP_TRIM deeper: where the hexagon is cut off for measuring)
    const k = Math.exp(-CUSP_TRIM), sh = Math.sinh(CUSP_TRIM), deep = (p) => [k * p[0] + sh * X[0], k * p[1] + sh * X[1], k * p[2] + sh * X[2]];
    end[i] = { kind: 'cusp', order: Infinity, len: 1, X, K, a, b, ta: deep(a), tb: deep(b) };
  }
  const refl = w.map(reflect);
  const gen = [mul(refl[1], refl[2]), mul(refl[2], refl[0]), mul(refl[0], refl[1])];
  // the polygon, counter-clockwise: for each end its corner, or its two feet
  const verts = [], sides = [];
  for (let i = 0; i < 3; i++) {
    const e = end[i];
    if (e.kind === 'cone') verts.push(e.P);
    // (a cusp: the hexagon reaches the ideal point; the polygon listed here is cut off by a chord well inside the
    // horoball, so that all of it is finite: nothing that is drawn or measured lies beyond)
    else if (e.kind === 'cusp') { verts.push(e.ta); sides.push({ from: verts.length - 1, chord: i, n: neg(lineThrough(e.ta, e.tb)) }); verts.push(e.tb); }
    else { verts.push(e.a); sides.push({ from: verts.length - 1, cuff: i, n: neg(e.n) }); verts.push(e.b); }
    sides.push({ from: verts.length - 1, seam: (i + 2) % 3, n: w[(i + 2) % 3] });
  }
  let c = [0, 0, 0];
  for (const v of verts) { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; }
  const centre = unitPt(c);
  let radius = 0;
  for (const v of verts) radius = Math.max(radius, dist(centre, v));
  let angles = 0;
  for (const e of ends) angles += isCone(e) ? Math.PI / e.cone : 0;
  return { ends, d, w, refl, gen, end, verts, sides, centre, radius, area: Math.PI - angles, flat: ends.filter((e) => e.cone === 2).length >= 2, cusped: ends.some(isCusp) };
}

function cuffEnd(len, K) {
  const a = posOf(K), b = pointOn(K, len / 2);
  return { kind: 'cuff', len, K, a, b, n: leftOf(K) };
}

/**
 * B's standard position seen from A's, when B's cuff j is glued to A's cuff i with the twist tw (in turns): B's
 * hexagon lies across the cuff, its in-foot at L / 2 + tw L along A's side. At tw = 0 the seams of the two line up.
 * The same formula read from B's side gives the inverse, so a twist does not depend on the side it is seen from.
 */
export function glue(hexA, i, hexB, j, tw) {
  const L = hexA.end[i].len;
  return mulAll(hexA.end[i].K, tx(L / 2 + tw * L), ROT_PI, inv(hexB.end[j].K));
}

/** Is the point x inside the hexagon (in its standard position), within tol? (All of it: a cusp's chord is no side of it.) */
export function inside(hex, x, tol = 1e-9) {
  for (const s of hex.sides) if (s.chord === undefined && mdot(x, s.n) > tol) return false;
  return true;
}

export { TAU };
