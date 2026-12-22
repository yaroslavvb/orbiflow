// Compile a Conway signature, with its optional parameters, into one cell of
// the tiling, the walls around it and the group they generate.
import { rebase } from './geometry.js';
import { spaces } from './math.js';
import { placesOf } from './names.js';
import { parseSignature } from './signature.js';
import { presentation } from './solver/presentation.js';
import { cell, observerAt, orbit } from './surface/cell.js';
import { hyperbolic } from './surface/hyperbolic.js';
import { sphere } from './surface/sphere.js';
import { wallpaper } from './surface/wallpaper.js';

// Each geometry returns its named features, an opening view and a reader of
// saved views. It gives either the outward side pairings of a cell or some
// steps that generate the group.
const compilers = { S: sphere, E: wallpaper, H: hyperbolic };
export function surface(source) {
  const input = typeof source === 'string' ? { sig: source } : source;
  const signature = parseSignature(input?.sig),
    { sig, kind, cost } = signature;
  const { center, steps, parameters, ...tile } = compilers[kind](signature, input);
  const observer = observerAt(spaces[kind], center);
  const { faces = orbit(observer, steps) } = tile,
    { walls, vertices } = cell(observer, faces);
  const { generators, group } = presentation(observer, walls, signature);
  // Features are numbered, and also seen from the cell.
  const features = tile.features.map((f, fi) => {
    const { matrix } = rebase({ ...observer, walls }, null, { matrix: f.frame });
    return { fi, ...f, home: matrix };
  });
  const radii = walls.length ? walls.map((w) => w.distance) : [1];
  return {
    ...tile,
    ...observer,
    kind,
    sig,
    cost,
    spec: { sig, ...parameters },
    faces,
    walls,
    vertices,
    scale: radii.reduce((a, b) => a + b) / radii.length,
    inradius: Math.min(...radii),
    features,
    generators,
    group,
    places: placesOf({ ...observer, sig, features, generators, walls }),
  };
}
