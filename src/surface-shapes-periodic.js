// surface-shapes-periodic.js — three surfaces that fill space, each a cover of the page's own opening orbifold.
//
// Schwarz's P and D (Hermann Amandus Schwarz, 1865 and later: Gesammelte Mathematische Abhandlungen I, 1890) and Alan Schoen's
// gyroid (Infinite periodic minimal surfaces without self-intersections, NASA TN D-5541, 1970). Each goes on without end three
// ways, so what stands here is a piece, cut out by a cube or a ball: its rims are no edges, and get no red rail.
//
// The triangle of ∗642 is their common brick: laid out by its three mirrors on P and on D, and by the turns alone on the
// gyroid, which has no mirror and no straight line. Ninety-six of them make the piece that repeats, a surface with three handles.
//
// They are drawn by the first terms of their Fourier series, cos x + cos y + cos z = 0 and its two sisters, as crystallographers
// draw them (von Schnering and Nesper, Nodal surfaces of Fourier series, 1991). These have the symmetries of the minimal surfaces
// exactly, and lie so near to them that the eye finds no difference.

import { levelMesh, within } from './surface-level.js';

const { PI, cos, sin, sqrt } = Math;
const cube = (r) => [[-r, -r, -r], [r, r, r]], ball = (r) => (x, y, z) => r - sqrt(x * x + y * y + z * z);

const schwarzP = (x, y, z) => -(cos(x) + cos(y) + cos(z));
const schwarzD = (x, y, z) => cos(x) * cos(y) * cos(z) - sin(x) * sin(y) * sin(z);
const gyroid = (x, y, z) => sin(x) * cos(y) + sin(y) * cos(z) + sin(z) * cos(x);

export const PERIODIC = {
  schwarz_p: { id: 'schwarz_p', closed: false, ends: true, sides: 2, mesh: (k) => levelMesh({ f: schwarzP, box: cube(1.1 * PI), cells: 44 * k, keep: within(cube(PI)) }), front: 1, eye: { az: 30, el: 25 } },
  schwarz_d: { id: 'schwarz_d', closed: false, ends: true, sides: 2, mesh: (k) => levelMesh({ f: schwarzD, box: cube(1.05 * PI), cells: 56 * k, keep: ball(PI) }), front: 1, eye: { az: 30, el: 25 } },
  gyroid: { id: 'gyroid', closed: false, ends: true, sides: 2, mesh: (k) => levelMesh({ f: gyroid, box: cube(1.5 * PI), cells: 60 * k, keep: ball(1.45 * PI) }), front: 1, eye: { az: 30, el: 25 } },
};
