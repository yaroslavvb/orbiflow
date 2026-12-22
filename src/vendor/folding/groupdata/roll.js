// groupdata/roll.js — the four groups whose tile is rolled, bent or twisted shut rather than folded flat:
// o (torus), ** (annulus, shown as a tube), *x (Moebius band), xx (Klein bottle, the classic one: src/folds/bottle.js).
// The lattice sizes set the 3D proportions; the orientation of each group in the plane sets what the default 3D view
// (from the -y side, 55 degrees up) shows.
//
// src/folds/roll.js reads every direction, period and axis from e1, e2 and reps, so nothing below is a convention it
// relies on — but the choices are deliberate (2026-11-09, after looking at both orientations of each group; ** turned
// on 10 Nov, round 4):
//   * o: the tube that is rolled first points AT the viewer (its axis is the y direction), so one looks into it and sees
//     its circle. e1 along x: the tile is rolled along x; the ring closes at the far left.
//   * ** lies ACROSS the view: mirrors are the vertical lines x = k w, the translation (0, b) rolls the strip along y,
//     so the tube's axis runs left to right and the finished tube is seen from the side, with the comma on its front
//     (round-3 finding 44: with the axis pointing away, the near rim drew 1.25 times the far one, a lampshade).
//   * The Moebius band's strip is horizontal (mirrors y = k w, glide (x, y) -> (x + T, w - y) and its translates): its
//     two ends curl toward the viewer and the seam closes in front.
//   * Proportions. R = radius of the ring; the ring stage makes the shape longer by sigma and thinner by sigma (area
//     kept), sigma = sqrt(wanted ratio / the lattice's own ratio); the wanted ratios are in TUNE in src/folds/roll.js.
//       o   tube radius L / 2 pi, ring length h2:                        R = 2.6 tube radii with sigma = 1.10
//       **  radius b / 2 pi, length w:                                   1.6 diameters long, isometric
//       *x  half-width w / 2, ring length T:                             R = 1.5 half-widths with sigma = 1.53
//           (the owner's comment of 13 Nov 2026, "*x visualizaiton is too narrow, I want the segment to be more balanced
//           between x repeats and y repeats": the tile is T x w = 1.2 x 0.6, 2 : 1 as **'s, no longer 1.6 x 0.3; the
//           plane shows about 2 tiles across and 4 up. A band from a strip this wide needs the stretch to keep R above
//           its half-width: the lattice alone gives R = 0.64 half-widths)

import { IDENT, iso } from '../geom.js';

/** Quadratic form [q11,q12,q22] in which the vectors u and v are orthonormal: Q = B^-T B^-1, B = [u v]. */
function metricFromBasis(u, v) {
  const det = u[0] * v[1] - u[1] * v[0];
  // rows of B^-1
  const r0 = [v[1] / det, -v[0] / det], r1 = [-u[1] / det, u[0] / det];
  const q = (i, j) => r0[i] * r0[j] + r1[i] * r1[j];
  return [q(0, 0), q(0, 1), q(1, 1)];
}

// o: e1 = (L, 0), e2 = (s, h2)
const oE1 = [0.72, 0], oE2 = [0.2, 1.56];

// **: mirrors x = k w, translation (0, b) along them
const ssB = 1.2, ssW = 0.6;

// *x: strip of width w between the mirrors y = k w; glide translation T along x
const sxT = 1.2, sxW = 0.6;

// xx: glide (x, y) -> (-x, y + A); translation (b, 0) across the glide axes
const xxB = 0.9, xxA = 1.7;

export default [
  {
    id: 'o', shape: 'torus',
    e1: oE1, e2: oE2,
    reps: [{ ...IDENT }],
    fold: 'torus', kaleido: null,
    viewHalf: 1.35,
    // (a translation-only group has one Dirichlet shape per metric: in this one its tile is the parallelogram of e1, e2)
    presets: [{ seed: [(oE1[0] + oE2[0]) / 2, (oE1[1] + oE2[1]) / 2], metric: metricFromBasis(oE1, oE2) }],
  },
  {
    id: '**', shape: 'tube',
    e1: [2 * ssW, 0], e2: [0, ssB],
    reps: [{ ...IDENT }, iso(-1, 0, 0, 1, 0, 0)],            // the mirror x = 0
    fold: 'cylinder', kaleido: null,
    viewHalf: 1.05, center: [ssW / 2, ssB / 2],
    presets: [{ seed: [ssW / 2, ssB / 2] }],
  },
  {
    id: 'xx', shape: 'Klein bottle',
    e1: [xxB, 0], e2: [0, 2 * xxA],
    reps: [{ ...IDENT }, iso(-1, 0, 0, 1, 0, xxA)],          // the glide (x, y) -> (-x, y + A)
    fold: 'klein', kaleido: null,
    viewHalf: 1.35, center: [xxB / 8, xxA / 2],
    presets: [{ seed: [0, xxA / 2] }],                       // on a glide axis: a rectangle
  },
  {
    id: '*x', shape: 'Möbius band',
    // centred cell 2T x 2w: mirrors y = k w, glide axes y = w / 2 + k w
    e1: [sxT, -sxW], e2: [sxT, sxW],
    reps: [{ ...IDENT }, iso(1, 0, 0, -1, 0, 0)],            // the mirror y = 0
    fold: 'mobius', kaleido: null,
    viewHalf: 1.15, center: [sxT / 2, sxW / 2],
    presets: [{ seed: [sxT / 2, sxW / 2] }],                 // on the glide axis: a rectangle
  },
];
