// groupdata/hinge.js — the eight groups that are index-2 subgroups of a kaleidoscope.
// Their orbifold is two copies (front/back) of the kaleidoscope cell T, glued along the sides of T that are
// NOT mirrors of the group and open along the sides that are. Fold type 'hinge': fold the tile flat along the
// kaleidoscope's mirror lines (rigid hinges), then puff it open.
//
// The cut is a tile of two cells with one crease, a sheet folded in half (2222 excepted: the envelope, four flaps over
// the cell). src/folds/hinge.js folds every piece onto the kaleidoscope cell that holds the seed; a seed ON a crease is
// a cut symmetric in it, and its cell is the one on the +(0.37, 0.93) side of the crease (the nudge of mesh.js). In the
// four groups with a mirror rim (22*, 2*22, 4*2, 3*3) that cell has its mirror side toward the default camera (which
// looks from -y, 55 degrees up), so the mouth of the folded shape opens toward the viewer.

import { IDENT, rot, refl, glide, compose } from '../geom.js';
import { cyclic, kRect, k442, k442small, k632, k333, S3 } from '../kaleido.js';

const PI = Math.PI;
const R4 = cyclic(4);
const R3 = cyclic(3);
const Md = refl(0.25, 0.25, (3 * PI) / 4); // the mirror x + y = 1/2 of p4g
const M0 = refl(0, 0, 0);

export default [
  {
    id: '2222', shape: 'pillow',
    e1: [1.3, 0], e2: [0, 1.0],
    reps: [{ ...IDENT }, rot(PI)],
    fold: 'hinge', kaleido: kRect(1.3, 1.0),
    viewHalf: 1.25,
    presets: [{ seed: [0.325, 0.25] }],
  },
  {
    id: '22*', shape: 'pillowcase',
    e1: [1.3, 0], e2: [0, 1.6],
    // half-turn at the origin, mirror y = 0.4, glide along x = 0
    reps: [{ ...IDENT }, rot(PI), refl(0, 0.4, 0), glide(0, 0, PI / 2, 0.8)],
    fold: 'hinge', kaleido: kRect(1.3, 0.8),
    viewHalf: 1.35,
    // the seed's cell [0.65, 1.3] x [0.4, 0.8] has its mirror side NEAR (y = 0.4): the mouth of the folded pillowcase
    // faces the default camera
    presets: [{ seed: [0.65, 0.6] }],
  },
  {
    id: '2*22', shape: 'corner pocket',
    e1: [0.8, 0.6], e2: [-0.8, 0.6], // centred rectangular cell 1.6 x 1.2
    reps: [{ ...IDENT }, rot(PI), refl(0, 0, PI / 2), refl(0, 0, 0)],
    fold: 'hinge', kaleido: kRect(0.8, 0.6),
    viewHalf: 1.2, center: [0.4, 0.3],   // the window is centred on the cone point of the default tile
    // the seed's cell [0.4, 0.8] x [0, 0.3]: its open corner (0.8, 0) is the near right one
    presets: [{ seed: [0.4, 0.15] }],
  },
  {
    id: '442', shape: 'triangular pillow',
    e1: [1, 0], e2: [0, 1],
    reps: R4,
    fold: 'hinge', kaleido: k442(),
    viewHalf: 1.1, center: [0.25, 0.5],
    // the seed's cell: (0,0) (0,1/2) (1/2,1/2)
    presets: [{ seed: [0.25, 0.25] }],
  },
  {
    id: '4*2', shape: 'cone pouch',
    e1: [1, 0], e2: [0, 1],
    reps: R4.concat(R4.map((r) => compose(Md, r))),
    fold: 'hinge', kaleido: k442small(),
    viewHalf: 1.1,
    // the seed's cell (1/2,1/2) (0,1/2) (1/4,1/4), next to the 4-fold centre (1/2, 1/2): its mirror side faces the
    // default camera (down-left). A seed on its side x = y gives a triangle
    presets: [{ seed: [0.35, 0.35] }],
  },
  {
    id: '333', shape: 'triangular pillow',
    e1: [1, 0], e2: [0.5, S3 / 2],
    reps: R3,
    fold: 'hinge', kaleido: k333(),
    viewHalf: 1.1,
    // the seed's cell: (1,0) (1/2,-sqrt3/6) (1/2,sqrt3/6)
    presets: [{ seed: [0.5, 0] }],
  },
  {
    id: '3*3', shape: 'cone pouch',
    e1: [1, 0], e2: [0.5, S3 / 2],
    reps: R3.concat(R3.map((r) => compose(M0, r))),
    fold: 'hinge', kaleido: k632(),
    viewHalf: 1.1,
    // the seed's cell (1,0) (1/2,0) (1/2,sqrt3/6): its mirror side is y = 0, the near one
    presets: [{ seed: [0.5, 0.1] }],
  },
  {
    id: '632', shape: 'triangular pillow',
    e1: [1, 0], e2: [0.5, S3 / 2],
    reps: cyclic(6),
    fold: 'hinge', kaleido: k632(),
    viewHalf: 1.1,
    // the seed's cell: (1,0) (1/2,0) (1/2,sqrt3/6)
    presets: [{ seed: [0.5, 0.15] }],
  },
];
