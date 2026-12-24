// Compile a Conway signature into a scene: one cell of the tiling, the walls around
// it, the group they generate, and all that the camera, the prints and the controls
// need to know of it.
import { homeOf } from './fold.js';
import { TAU, near, spaces, times, total } from './math.js';
import { cellOf } from './surface/cell.js';
import { hyperbolic } from './surface/hyperbolic.js';
import { marksOf } from './surface/marks.js';
import { pathsOf } from './surface/paths.js';
import { placesOf } from './surface/places.js';
import { presentation } from './surface/presentation.js';
import { shaderOf } from './surface/shader.js';
import { parseSignature, tooLarge } from './surface/signature.js';
import { mirrored } from './surface/tiles.js';
import { sphere } from './surface/sphere.js';
import { wallpaper } from './surface/wallpaper.js';

// Each geometry returns its named features, the opening view and a reader and a writer
// of saved views. It gives either the faces of the cell, each as the motion over it to
// a neighbor, or some steps that generate the group.
const compilers = { S: sphere, E: wallpaper, H: hyperbolic };
export function surface(text) {
  const signature = parseSignature(text);
  const { sig, kind, cost } = signature;
  const { center, steps, faces, ...rest } = compilers[kind](signature);
  const cell = cellOf(spaces[kind], { center, steps, faces });
  const { walls, vertices } = cell;
  // Far out from the middle of a very large cell the numbers fail. If it is closed its angles
  // tell its area, and that shows it.
  const area = Math.PI * (walls.length - 2) - total(vertices.map((v) => v.angle));
  const closed = kind === 'H' && vertices.length === walls.length;
  if (closed && Math.abs(area / (TAU * (cost - 2)) - 1) > 1e-3) throw tooLarge();
  const { generators, group } = presentation(cell, signature);
  // Features are numbered, and also seen from the cell.
  const features = rest.features.map((f, number) => ({ number, ...f, home: homeOf(cell, f.frame) }));
  const distances = walls.length ? walls.map((w) => w.distance) : [1];
  const corners = vertices.filter((v) => !v.ideal).map((v) => cell.G.dist(cell.center, v));
  const scene = {
    ...rest,
    ...cell,
    kind,
    sig,
    cost,
    tiles: rest.tiles ?? mirrored(cell.G, ...rest.tile),
    inradius: Math.min(...distances), // to the nearest wall
    radius: total(distances) / distances.length, // to the walls, on average
    reach: Math.max(0, ...corners), // to the farthest corner that is not at infinity
    features,
    generators,
    group,
    // Does a symmetry take each point of the sphere to the opposite one?
    opposite: kind === 'S' && near(homeOf(cell, times(-1, cell.world)), cell.world),
  };
  const places = placesOf(scene);
  const paths = pathsOf({ ...scene, places });
  return { ...scene, ...shaderOf(scene), places, paths, marks: marksOf(scene) };
}
