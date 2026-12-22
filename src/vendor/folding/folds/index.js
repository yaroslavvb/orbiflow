// folds/index.js — one door to the fold modules (SPEC 5.3, 5.12). OWNER: integrator.
//
//   createFold(group, domain, mesh)  -> Fold    the fold of group.fold
//   foldMeshOptions(group)           -> options for buildMesh(group, domain, …) that suit the group's fold
//
// The two shapes that pass through themselves, the Klein bottle and the cross-cap, fold the group's default cut with
// nothing passing through anything; their sheet is cut along the tile's sides (src/folds/recut.js).
//
// Which module folds what:
//   hinge                              src/folds/hinge.js      2222, 22*, 2*22, 442, 4*2, 333, 3*3, 632
//   torus | cylinder | mobius          src/folds/roll.js       o, **, *x
//   klein                              src/folds/bottle.js     xx   (the classic bottle, 14 Nov 2026)
//   crosscap                           src/folds/crosscap.js   22x
//   disc                               src/folds/disc.js       *2222, *442, *333, *632   (15 Nov 2026: the tile of a
//                                                               kaleidoscope has no zipper, so it IS the surface and
//                                                               nothing folds)
//
// The Fold that comes back is the module's own object (SPEC 5.3: mesh, stops, duration, at(t), and whatever extras the
// module documents: doubleLine(t) and stage(t) for klein, doubleLine(t) for crosscap, still for disc). **Draw from
// fold.mesh, never from the mesh passed in**: the hinge and cross-cap folds hand back a mesh with a finer outline (the
// cross-cap also with more triangles).
//
// The mesh density. A rolled tube of 25 flat facets looks faceted (and the bottle's neck is narrow), so the roll
// folds and the bottle ask for a finer grid than the default of mesh.js (DENSITY: steps across the tile's longer side).
// foldMeshOptions hands that to buildMesh, so nothing is built twice. Every other tile has the
// rings of fan.js: a pillow starts as the page's ball, and a kaleidoscope's tile, flat as it stays, as the page's domed
// plate (until Sat 12 Dec 2026 it had 36 triangles, and the dome's light broke up on them).

import createHinge from './hinge.js';
import { cylinderFold, mobiusFold, torusFold } from './roll.js';
import createBottle from './bottle.js';
import createCrosscap from './crosscap.js';
import createDisc from './disc.js';
import { crossesItself, cutAlongSides } from './recut.js';

const MAKERS = {
  hinge: createHinge,
  torus: torusFold, cylinder: cylinderFold, mobius: mobiusFold,
  klein: createBottle,           // the classic bottle (folds/bottle.js)
  crosscap: createCrosscap,
  disc: createDisc,
};
const DENSITY = { torus: 88, cylinder: 60, mobius: 80, klein: 104 };

/** Options for buildMesh(group, domain, options) that suit this group's fold. */
export function foldMeshOptions(group) {
  const density = DENSITY[group.fold] || 'fan';
  // (the bottle starts on the page's ball with two pinched caps, its tile's narrow side, x, once round the ball over
  // both: finer that way than its tube asks, and its rim's lines finer too)
  return group.fold === 'klein' ? { density, aspect: 1.5, boundaryStep: Math.sqrt(group.domainArea) / 160 } : { density };
}

/** The fold of `group` for the tile `domain` with the mesh buildMesh(group, domain, foldMeshOptions(group)). */
export function createFold(group, domain, mesh) {
  const fold = MAKERS[group.fold](group, domain, mesh);
  return crossesItself(group) ? { ...fold, type: 'recut', mesh: cutAlongSides(group, domain, fold.mesh) } : fold;
}
