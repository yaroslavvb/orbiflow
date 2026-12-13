// folds/index.js — one door to the four fold modules (SPEC 5.3, 5.12). OWNER: integrator.
//
//   createFold(group, domain, mesh?, opts?) -> Fold      the fold of group.fold; builds the tile mesh itself when none is given
//   buildFold(group, domain, opts?)        -> Fold      = createFold(group, domain, null, opts)
//   foldMeshOptions(group)                 -> options for buildMesh(group, domain, …) that suit the group's fold
//   foldOptions(opts)                      -> the options handed to the fold module (the anchor checked, see below)
//   FOLD_TYPES                             the seven values of group.fold
//   canRecut(group)                        does the group have the motion "re-cut first" (xx, 22x)?
//
// Re-cut first (13 Nov 2026; src/folds/recut.js). opts.recut === true asks for the motion "re-cut first" where the
// group has one — the two shapes that pass through themselves, the Klein bottle and the cross-cap: the tile is first
// re-cut into the group's default cut (its pieces carried there by elements of the group), which then folds with
// nothing passing through anything. Every other group, and opts.recut left out, gives the module's own fold (the
// "direct" fold: what the fold modules' own tests and the 22x lab's "One piece" use). The app asks for it.
//
// The anchor (SPEC 7, anchor contract). opts.anchor = [x, y] is a plane point that the app sets when a group or a
// preset is chosen (the preset's seed, in straight coordinates; no preset seed is moved by clampSeed) and does NOT
// change while the cut is dragged or made wavy. The hinge and cross-cap folds make the shape at t = 1 depend on the
// anchor only, so the folded shape stays put while the seams slide over it. Every module receives it; one that does
// not use it ignores it. A missing anchor means anchor = seed (the v1 behaviour). Anything but two finite numbers is
// dropped here, so a module only ever sees a well-formed anchor or none.
//
// Which module folds what:
//   hinge                              src/folds/hinge.js      2222, 22*, 2*22, 442, 4*2, 333, 3*3, 632
//   torus | cylinder | mobius          src/folds/roll.js       o, **, *x
//   klein                              src/folds/bottle.js     xx   (the classic bottle, 14 Nov 2026; roll.js still holds
//                                                               the figure-8 bottle it replaced, used by no group)
//   crosscap                           src/folds/crosscap.js   22x
//   disc                               src/folds/disc.js       *2222, *442, *333, *632   (15 Nov 2026: the tile of a
//                                                               kaleidoscope has no zipper, so it IS the surface and
//                                                               nothing folds; the paper-snowflake fold of a star of
//                                                               tiles, src/folds/snowflake.js, stays in the tree, used
//                                                               by no group: those tiles are the tiling's, journey.js)
//
// The Fold that comes back is the module's own object (SPEC 5.3: mesh, stops, duration, at(t), and whatever extras the
// module documents: doubleLine(t) and stage(t) for klein, doubleLine(t) for crosscap, still for disc,
// kinematics for hinge and crosscap). **Draw from fold.mesh, never from the mesh passed in**: the hinge and cross-cap folds hand back a mesh
// with a finer outline (the cross-cap also with more triangles), and a
// roll fold a finer mesh when the one it was given is too coarse for a round tube.
//
// The mesh density. A rolled tube of 25 flat facets looks faceted (and the bottle's neck is narrow), so the roll
// folds and the bottle ask for a finer grid than the default of mesh.js (rollDensity: o 88, ** 60, *x 80, xx 104 steps across
// the tile's longer side). foldMeshOptions hands that to buildMesh, so nothing is built twice. Every other tile has the
// rings of fan.js: a pillow starts as the page's ball, and a kaleidoscope's tile, flat as it stays, as the page's domed
// plate (until Sat 12 Dec 2026 it had 36 triangles, and the dome's light broke up on them).

import { buildMesh } from '../mesh.js';
import createHinge from './hinge.js';
import createRoll, { rollDensity } from './roll.js';
import createBottle from './bottle.js';
import createCrosscap from './crosscap.js';
import createDisc from './disc.js';
import createRecut, { canRecut } from './recut.js';

export { canRecut };

const MAKERS = {
  hinge: createHinge,
  torus: createRoll, cylinder: createRoll, mobius: createRoll,
  klein: createBottle,           // the classic bottle (folds/bottle.js); roll.js keeps the figure-8 one, used by no group
  crosscap: createCrosscap,
  disc: createDisc,
};
const ROLLS = new Set(['torus', 'cylinder', 'mobius', 'klein']);

/** The values group.fold can take. */
export const FOLD_TYPES = Object.keys(MAKERS);

/** Options for buildMesh(group, domain, options) that suit this group's fold ({} = the defaults of mesh.js). */
export function foldMeshOptions(group) {
  // (the bottle starts on the page's ball with two pinched caps, its tile's narrow side, x, once round the ball over
  // both: finer that way than its tube asks, and its rim's lines finer too)
  if (group.fold === 'klein') return { density: rollDensity(group), aspect: 1.5, boundaryStep: Math.sqrt(group.domainArea) / 160 };
  return ROLLS.has(group.fold) ? { density: rollDensity(group) } : { density: 'fan' };
}

/**
 * The options a fold module is given: a shallow copy of `opts` whose `anchor`, if present, is a fresh [x, y] of two
 * finite numbers; a malformed anchor (not two finite numbers) is left out, which means anchor = seed. `opts` itself is
 * never changed.
 */
export function foldOptions(opts) {
  const out = opts && typeof opts === 'object' ? { ...opts } : {};
  if ('anchor' in out) {
    const a = out.anchor;
    const x = a && a.length >= 2 ? Number(a[0]) : NaN, y = a && a.length >= 2 ? Number(a[1]) : NaN;
    if (a && typeof a !== 'string' && Number.isFinite(x) && Number.isFinite(y)) out.anchor = [x, y];
    else delete out.anchor;
  }
  return out;
}

/**
 * The fold of `group` for the tile `domain`.
 *   mesh   the tile mesh, if the caller has one (buildMesh(group, domain, foldMeshOptions(group))); otherwise it is
 *          built here.
 *   opts   passed on to the fold module through foldOptions (see each module). The app passes { anchor }.
 */
export function createFold(group, domain, mesh = null, opts = {}) {
  const make = MAKERS[group.fold];
  if (!make) throw new Error(`folds: no fold module for fold type "${group.fold}" (group ${group.id})`);
  if (!mesh) mesh = buildMesh(group, domain, foldMeshOptions(group));
  const o = foldOptions(opts), recut = o.recut === true && canRecut(group);
  delete o.recut;
  const fold = recut ? createRecut(group, domain, mesh, o, make, foldMeshOptions(group)) : make(group, domain, mesh, o);
  if (!fold || typeof fold.at !== 'function' || !fold.mesh) throw new Error(`folds: the ${group.fold} module returned no fold for ${group.id}`);
  return fold;
}

/** createFold with the mesh built here. */
export function buildFold(group, domain, opts = {}) { return createFold(group, domain, null, opts); }

export default createFold;
