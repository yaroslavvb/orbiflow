// features.js — what can sit at a site of a body: nothing, a hole (scene.js, addCell), and what a zipper makes of holes.
//
// Every builder takes the scene, the layout and a site index (two for a tube), builds the cell(s) and
// whatever is attached. `progress` is a function returning 0 (open: the hole or holes
// with their arrows) .. 1 (zipped). Chapter 8, pp. 94-95:
//   cap          one hole, its two zips in opposite senses   the hole just closes
//   crosscap     one hole, its two zips in the same sense    each rim point meets the opposite one; the sheet crosses itself
//   handle       two holes, zips in opposite senses          two tubes grow out of the same side and meet
//   crosshandle  two holes, zips in the same sense           one tube grows out, the other in; they meet through the sheet
// A cap is a hole that moves (../zipper/parts.js, addPurse); a crosshandle is never made here (../zipper/view.js).

import { addCell, addTubeHalf, addCrosscap, noHole, roundHole, ringPoints, chevron } from './scene.js';
import { bezier } from './curve.js';
import { SIZES } from './layouts.js';
import { add, sub, norm, cross, addScaled, smooth, ramp } from './vec.js';

export const LINE_W = 2.6;

export function addEmpty(scene, L, s) {
  const { site, boundary } = L.sites[s];
  // (in eight rings: with four the ball's outline had corners one saw, a pixel of his iPad deep, and they turned with it)
  addCell(scene, { site, boundary, Rs: L.Rs, hole: noHole, ni: 8 });
}

/**
 * A hole whose rim is zipped to itself crosswise. p. 94, "Zipping a crosscap". The rim's two halves are the two zips,
 * each in color() and with an arrowhead half-way, which goes as they close.
 */
export function addCrosscapFeature(scene, L, s, { progress, color, axis, rh = SIZES.hole * L.R, sense = 1 }) {
  const { site, boundary } = L.sites[s], { n, R } = L, rc = SIZES.rc * R;
  const cell = addCell(scene, { site, boundary, Rs: L.Rs, hole: roundHole(rc), ni: 2 });
  const { seam } = addCrosscap(scene, { site, rc, rh, H: SIZES.H * R, k: SIZES.k * R, n, rim: cell.rim, progress: () => smooth(progress()), axis });
  const j0 = Math.round((axis / (2 * Math.PI)) * n), starts = [j0, j0 + n / 2];
  scene.addLines((sc) => {
    const alpha = 1 - 0.55 * ramp(progress(), 0.97, 1), arrow = (1 - ramp(progress(), 0.75, 0.95)) * alpha, out = [];
    for (const c of starts) {
      out.push({ points: ringPoints(sc, seam, n, c, c + n / 2), color: color(), width: LINE_W, alpha, xray: 0.4 });
      const head = arrow > 0.01 ? chevron(sc, seam, n, c + n / 4, sense, 0.1) : null;
      if (head) out.push({ points: head, color: color(), width: LINE_W + 0.4, alpha: arrow, xray: 0.4 });
    }
    return out;
  });
  scene.addMarkers((sc) => (progress() < 0.999 ? starts.map((c) => ({ p: sc.point(seam(c)), color: color(), size: 7, shape: 'dot' })) : null));
}

/**
 * A handle: two holes joined by a tube, both halves of which leave on the outside and meet over the sheet. p. 95.
 * endA, endB: how each half ends (scene.js, addTubeHalf: end). -> the ring of each half's end
 */
export function addTube(scene, L, a, b, { progress, endA = null, endB = null }) {
  const { n, R } = L, A = L.sites[a], B = L.sites[b], jA = A.toward.get(b), jB = B.toward.get(a);
  if (jA === undefined || jB === undefined) throw new Error('addTube: the two sites are not neighbours');
  const rt = SIZES.rt * R, f = SIZES.f * R, hole = roundHole(rt + f);
  const cellA = addCell(scene, { site: A.site, boundary: A.boundary, Rs: L.Rs, hole });
  const cellB = addCell(scene, { site: B.site, boundary: B.boundary, Rs: L.Rs, hole });
  const PA = A.site.origin, PB = B.site.origin, nA = A.site.n, nB = B.site.n;
  const l = SIZES.arch * R * 1.5;                       // the two holes lean apart on the ball: reach further
  const curve = bezier([PA, addScaled(PA, nA, l), addScaled(PB, nB, l), PB]);
  // each half as many rings as its bend asks for (scene.js tubeStations), its foot fitted to the ball's sheet (site)
  const half = { curve, W: norm(cross(norm(add(nA, nB)), sub(PB, PA))), rt, f, n, meet: curve.length / 2, grow: () => smooth(progress()) };
  return [
    addTubeHalf(scene, { ...half, from: 'A', foot: (c) => cellA.rim(jA + c), orient: 1, end: endA, site: A.site }).end,
    addTubeHalf(scene, { ...half, from: 'B', foot: (c) => cellB.rim(jB - c), orient: -1, end: endB, site: B.site }).end,
  ];
}
