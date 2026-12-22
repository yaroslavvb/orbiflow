// groupdata/crosscap.js — 22x (pgg): the projective plane with two cone points of order 2.
// Its half-turn subgroup p2 is an index-2 subgroup of the kaleidoscope kRect(a, b) below, whose doubled cell is
// the pillow; the two glides act on that pillow as the antipodal map. Fold type 'crosscap': fold the tile onto half
// of the pillow (hinge + puff), then zip the pillow's antipodal points together (a cross-cap).
//
// The lattice: the kaleidoscope cell is a/2 x b/2 = 0.65 x 0.9, and the tile folds once into a pocket 0.65 wide and 0.45
// deep, so the closed shape is about as long as it is wide (with the first lattice, 1.5 x 1.2, it was a fan 0.75 wide
// and 0.3 deep).
//
// The cut: the seed is the middle of the FAR side of the cell [0, a/2] x [0, b/2]. The tile is the rectangle
// [0, a/2] x [b/4, 3b/4] with the two cone points in the middles of its short sides; it folds once, along the line
// through them, into the far half of the pillow: a pocket whose open mouth faces the default camera (which looks from
// -y). Closing that mouth is all that is left for the second stage, and nothing has to pass through anything before the
// rim meets itself.

import { IDENT, rot, glide } from '../geom.js';
import { kRect } from '../kaleido.js';

const PI = Math.PI;
const a = 1.3, b = 1.8;

export default [
  {
    id: '22x', shape: 'cross-cap',
    e1: [a, 0], e2: [0, b],
    // half-turn at the origin; glide along y = b/4 by a/2; glide along x = a/4 by b/2
    reps: [{ ...IDENT }, rot(PI), glide(0, b / 4, 0, a / 2), glide(a / 4, 0, PI / 2, b / 2)],
    fold: 'crosscap',
    kaleido: kRect(a, b),          // contains the half-turn subgroup with index 2 (NOT the glides)
    viewHalf: 1.35,
    presets: [{ seed: [a / 4, b / 2] }],
  },
];
