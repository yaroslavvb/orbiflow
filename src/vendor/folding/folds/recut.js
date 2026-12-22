// folds/recut.js — the tile of the two shapes that pass through themselves, the Klein bottle (xx) and the cross-cap
// (22x), cut along its own sides. 13 Nov 2026, the owner, after the 22x lab (its motion "Re-cut first"): "for the
// motion use 'Re-cut first' in the cases where there is a self-intersection of the surface".
//
// The closed shape of these two groups crosses itself along a line. Folded as ONE sheet, a tile whose inside holds
// both sheets that cross there has to pass paper through paper on the way. The group's DEFAULT cut is the tile whose
// own cut runs along the lines that land on the double line — the Pocket of 22x, the Rectangle of xx — so it closes
// with nothing passing through anything: its rims MEET on the double line. It is the cut the Unfold opens, and the
// sheet is cut to it exactly: no triangle reaches over a side, and no vertex is shared between two pieces.

import { clipHalfPlane, twiceArea } from '../geom.js';

const CROSSING = new Set(['klein', 'crosscap']);
/** Does the closed shape of the group have a line of self-intersection? */
export const crossesItself = (group) => CROSSING.has(group.fold);

/**
 * The fold's mesh cut along the tile's sides: what a triangle has beyond one (its corners are rounded to 32 bits) is
 * clipped off, and every triangle, and every sample of the outline, goes with the piece it lies in.
 */
export function cutAlongSides(group, domain, mesh) {
  const size = Math.sqrt(group.domainArea);
  const sides = domain.edges.map((e) => { const l = Math.hypot(e.nx, e.ny) || 1; return [e.nx / l, e.ny / l, e.c / l]; });
  // the mesh's own points, and after them the ones a clip makes, welded by their place
  const points = Array.from(mesh.xy), made = new Map();
  const newPoint = (x, y) => {
    const key = Math.round(x * 4e6 / size) + ',' + Math.round(y * 4e6 / size);
    let id = made.get(key);
    if (id === undefined) { id = points.length / 2; made.set(key, id); points.push(x, y); }
    return id;
  };
  const xy = [], cell = [], tri = [], own = new Map();
  /** The piece's own vertex at a point. */
  const vertex = (id, piece) => {
    const key = id * 4096 + piece;
    let v = own.get(key);
    if (v === undefined) { v = cell.length; own.set(key, v); cell.push(piece); xy.push(points[2 * id], points[2 * id + 1]); }
    return v;
  };
  for (let t = 0; t < mesh.tri.length; t += 3) {
    let poly = [0, 1, 2].map((k) => { const v = mesh.tri[t + k]; return [points[2 * v], points[2 * v + 1], v]; });
    for (const [nx, ny, c] of sides) poly = clipHalfPlane(poly, nx, ny, c, 1e-9 * size);
    // (the triangle's own corners come through with their number; a crossing has none yet)
    const ids = poly.map((p) => (p.length > 2 ? p[2] : newPoint(p[0], p[1])));
    for (let k = 1; k + 1 < ids.length; k++) {
      if (!(twiceArea(points, ids[0], ids[k], ids[k + 1]) > 1e-14 * size * size)) continue;
      const piece = mesh.locate((poly[0][0] + poly[k][0] + poly[k + 1][0]) / 3, (poly[0][1] + poly[k][1] + poly[k + 1][1]) / 3);
      tri.push(vertex(ids[0], piece), vertex(ids[k], piece), vertex(ids[k + 1], piece));
    }
  }
  return {
    n: cell.length, xy: Float32Array.from(xy), cell: Uint16Array.from(cell), tri: Uint32Array.from(tri), creases: mesh.creases,
    boundary: mesh.boundary.map((b) => ({ ...b, cells: b.cells.map((_, j) => mesh.locate(b.pts[2 * j], b.pts[2 * j + 1])) })),
  };
}
