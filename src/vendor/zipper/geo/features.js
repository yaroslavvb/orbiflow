// features.js — what can sit at a site of a body: nothing, a hole (scene.js, addCell), and what a zipper makes of holes.
//
// Every builder takes the scene, the layout and a site index (two for a tube), builds the cell(s) and
// whatever is attached. `progress` is a function returning 0 (open: the hole or holes) .. 1 (zipped). The lines on it
// are the caller's. Chapter 8, pp. 94-95:
//   cap          one hole, its two zips in opposite senses   the hole just closes
//   crosscap     one hole, its two zips in the same sense    each rim point meets the opposite one; the sheet crosses itself
//   handle       two holes, zips in opposite senses          two tubes grow out of the same side and meet
//   crosshandle  two holes, zips in the same sense           one tube grows out, the other in; they meet through the sheet
// A cap is a hole that moves (../zipper/parts.js, addPurse); a crosshandle is never made here (../zipper/view.js).

import { addCell, addTubeHalf, addCrosscap, noHole, roundHole } from './scene.js';
import { bezier } from './curve.js';
import { SIZES } from './layouts.js';
import { add, sub, norm, cross, addScaled, smooth } from './vec.js';

export const LINE_W = 2.6;

export function addEmpty(scene, L, s) {
  const { site, boundary } = L.sites[s];
  // (in eight rings: with four the ball's outline had corners one saw, a pixel of his iPad deep, and they turned with it)
  addCell(scene, { site, boundary, Rs: L.Rs, hole: noHole, ni: 8 });
}

/** The cross-cap at the site s of L (scene.js, putOnCap): zipped from a hole of radius rh, its seam highest in the direction `axis`. */
export const capAt = (L, s, { axis, rh = SIZES.hole * L.R }) => ({ site: L.sites[s].site, rc: SIZES.rc * L.R, rh, H: SIZES.H * L.R, k: SIZES.k * L.R, axis });
/** A hole whose rim is zipped to itself crosswise. p. 94, "Zipping a crosscap". -> its rim, and then its seam: the ring of n samples */
export function addCrosscapFeature(scene, L, s, { progress, axis, rh }) {
  const cap = capAt(L, s, { axis, rh }), cell = addCell(scene, { site: cap.site, boundary: L.sites[s].boundary, Rs: L.Rs, hole: roundHole(cap.rc), ni: 2 });
  return addCrosscap(scene, { cap, n: L.n, rim: cell.rim, progress: () => smooth(progress()) }).seam;
}

/** The handle between the sites a and b of L, whose halves meet in the middle: what both are made from (scene.js, tubeWall). */
export function handleLine(L, a, b) {
  const { R } = L, A = L.sites[a].site, B = L.sites[b].site;
  const l = SIZES.arch * R * 1.5;                       // the two holes lean apart on the ball: reach further
  const curve = bezier([A.origin, addScaled(A.origin, A.n, l), addScaled(B.origin, B.n, l), B.origin]);
  return { curve, W: norm(cross(norm(add(A.n, B.n)), sub(B.origin, A.origin))), rt: SIZES.rt * R, f: SIZES.f * R, meet: curve.length / 2 };
}
/**
 * A handle: two holes joined by a tube, both halves of which leave on the outside and meet over the sheet. p. 95.
 * -> the ring of each half's end, n columns each; column c stands above the rim's sample that lies c past the direction to the other hole, counted
 * counter-clockwise at a and clockwise at b
 */
export function addTube(scene, L, a, b, { progress }) {
  const { n } = L, A = L.sites[a], B = L.sites[b], jA = A.toward.get(b), jB = B.toward.get(a), line = handleLine(L, a, b);
  if (jA === undefined || jB === undefined) throw new Error('addTube: the two sites are not neighbours');
  const [cellA, cellB] = [A, B].map((S) => addCell(scene, { site: S.site, boundary: S.boundary, Rs: L.Rs, hole: roundHole(line.rt + line.f) }));
  // each half as many rings as its bend asks for (scene.js tubeStations), its foot fitted to the ball's sheet (site)
  const half = { ...line, n, grow: () => smooth(progress()) };
  return [
    addTubeHalf(scene, { ...half, from: 'A', foot: (c) => cellA.rim(jA + c), orient: 1, site: A.site }).end,
    addTubeHalf(scene, { ...half, from: 'B', foot: (c) => cellB.rim(jB - c), orient: -1, site: B.site }).end,
  ];
}
