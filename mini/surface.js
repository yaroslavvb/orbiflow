// Compile a Conway signature into a scene: one cell of the tiling, the walls around
// it, the group they generate, and all that the camera, the prints and the controls
// need to know of it.
import { homeOf } from './fold.js';
import { TAU, near, spaces, times, total } from './math.js';
import { namesOf } from './names.js';
import { cellOf } from './surface/cell.js';
import { flat } from './surface/flat.js';
import { hyperbolic } from './surface/hyperbolic.js';
import { marksOf } from './surface/marks.js';
import { pathFor, pathsOf } from './surface/paths.js';
import { placesOf } from './surface/places.js';
import { presentation } from './surface/presentation.js';
import { shaderOf } from './surface/shader.js';
import { parseSignature, tooLarge } from './surface/signature.js';
import { sphere } from './surface/sphere.js';

// Each geometry returns its named features, the tiles of Quotient, the opening view and a reader
// and a writer of saved views. It gives either the faces of the cell, each as the motion over it
// to a neighbor, or some steps that generate the group. A strip has its rims beside them.
const compilers = { S: sphere, E: flat, H: hyperbolic };

// A scene has its kind, sig and cost, and
//   G, center, world, local        the space, the middle of the cell, the frame that stands there and its inverse
//   walls, vertices                the sides and the corners of the cell, see surface/cell.js
//   inradius, radius, reach, area  how large it is
//   generators, relations          of the group, see surface/presentation.js
//   features, places, marks        cones and the like, those that Centre goes to, and what shows on the picture
//   paths, pathOf                  the ways that Play can go, and the one for a direction, see surface/paths.js
//   opening, savedView, viewOf     the view at the start, and a reader and a writer of the v of a link
//   tiles                          what Quotient paints, see surface/tiles.js
//   figure                         'strip' or 'rosette', of what goes only two ways
//   opposite                       whether a symmetry takes each point of a sphere to the opposite one
//   repeat, shortest               of a plane, after how much across and up it repeats, and where its shortest slide
//                                  takes the picture, in degrees
//   glsl, uniforms, normals, project, low, span
//                                  for the shaders, see surface/shader.js
export function surface(text) {
  const signature = parseSignature(text);
  const { sig, kind, cost } = signature;
  const G = spaces[kind];
  const { center, steps, faces, rims, features, ...rest } = compilers[kind](signature);
  const cell = cellOf(G, { center, steps, faces, rims });
  const { walls, vertices, world } = cell;
  // By Gauss and Bonnet the angles of a closed cell tell its area, and so does the cost. Far out in a
  // very large cell the numbers fail, and then the two differ.
  const area = Math.PI * (walls.length - 2) - total(vertices.map((v) => v.angle));
  const closed = kind === 'H' && vertices.length === walls.length;
  if (closed && Math.abs(area / (TAU * (cost - 2)) - 1) > 1e-3) throw tooLarge();
  const distances = walls.length ? walls.map((w) => w.distance) : [1];
  const corners = vertices.filter((v) => !v.ideal).map((v) => G.dist(center, v));
  const scene = {
    ...rest,
    ...cell,
    ...presentation(cell, signature), // the generators, the relations between them and a word for each wall
    kind,
    sig,
    cost,
    area: Math.abs(area), // of a cell with a curvature, and half of it where that has no two walls
    // Features are numbered, and also seen from the cell.
    features: features.map((f, number) => ({ number, ...f, home: homeOf(cell, f.frame) })),
    inradius: Math.min(...distances), // to the nearest wall
    radius: total(distances) / distances.length, // to the walls, on average
    reach: Math.max(0, ...corners), // to the farthest corner that is not at infinity
    // Does a symmetry take each point of the sphere to the opposite one?
    opposite: kind === 'S' && near(homeOf(cell, times(-1, world)), world),
  };
  const places = placesOf(scene);
  const names = namesOf({ ...scene, places });
  const generators = scene.generators.map((g, i) => ({ ...g, name: names[i] }));
  const paths = pathsOf({ ...scene, generators, places });
  const pathOf = (dir) => pathFor({ ...scene, paths }, dir);
  return { ...scene, ...shaderOf(scene), generators, places, paths, pathOf, marks: marksOf(scene) };
}
