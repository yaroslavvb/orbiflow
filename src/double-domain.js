// Unfold's regular octagon and the two pairs of pants in Pattern have the same
// seams but different lengths. Work on one sheet in cell coordinates (mesh.U)
// so a point keeps its place through the fold and on every density of the tile.
import { apply, dist, fromDisc, inv, lineThrough, mdot, mul, toDisc, tx, unitPt } from './hyp.js';
import { glue } from './pants.js';
import { handleWorld } from './unfold-handle-cell.js';

/** The edge a-b of a hexagon of the sheet, n its normal to the inside, and the edge k of the Pattern's hexagon h it goes to. */
export function edgeOf(a, b, n, h, k) {
  const A = h.verts[k], B = h.verts[(k + 1) % 6];
  const d = dist(a, b), D = dist(A, B);
  return { n, A, ratio: D / d, D, ch: Math.cosh(d), sh: Math.sinh(d) };
}

// Each half is a right-angled hexagon. The cut from touch[3] to
// touch[7] is the common cuff. Start with the mouth before the inner seam.
function half(cell, h, i) {
  const j = 4 * i, v = [...cell.verts.slice(j, j + 4), cell.touch[j + 3], cell.touch[(j + 7) % 8]];
  return v.map((a, k) => { const b = v[(k + 1) % 6]; return edgeOf(a, b, lineThrough(a, b), h, (2 * i + k) % 6); });
}

// Wachspress coordinates in the Klein polygon, in homogeneous form. With
// all angles right, a corner's weight is proportional to 1/(l_prev*l_next)
// where l = sinh(distance to a side). Multiply out the common denominator
// so points on lines and corners work too. No artificial interior diagonals.
export function interpolate(edges, U, l, w, corrected) {
  for (let j = 0; j < 6; j++) l[j] = Math.max(0, mdot(U, edges[j].n));
  let total = 0;
  for (let j = 0; j < 6; j++) {
    w[j] = l[(j + 1) % 6] * l[(j + 2) % 6] * l[(j + 3) % 6] * l[(j + 4) % 6];
    total += w[j];
  }
  if (!(total > 1e-30)) return unitPt(edges[0].A);
  for (let j = 0; j < 6; j++) corrected[j] = w[j] /= total;
  // On a side only its two vertices contribute. Its weighted sum is a
  // point at atanh(b*sinh(d)/(a + b*cosh(d))) from the first vertex.
  // Give it the same fraction of arc length on the new side. Fade that
  // correction with the side's weight to keep the interior smooth.
  for (let j = 0; j < 6; j++) {
    const e = edges[j], k = (j + 1) % 6, a = w[j], b = w[k];
    if (!a || !b) continue;
    const s = e.ratio * Math.atanh(Math.min(1 - 1e-12, b * e.sh / (a + b * e.ch)));
    const A = Math.sinh(e.D - s), B = Math.sinh(s);
    const delta = (a + b) * (b * A - a * B) / (A + B);
    corrected[j] += delta; corrected[k] -= delta;
  }
  const p = [0, 0, 0];
  for (let j = 0; j < 6; j++) {
    const { A } = edges[j], a = corrected[j];
    p[0] += a * A[0]; p[1] += a * A[1]; p[2] += a * A[2];
  }
  return unitPt(p);
}

// The two sides share the twist equally. Slide along the cuff inside its
// disjoint hyperbolic collar, fading to zero before the next cuff. Coordinates
// run the other way on the back sheet.
export function twist(p, collars, piece) {
  for (const { end, shift, width } of collars) {
    const r = Math.abs(Math.asinh(mdot(p, end.n))) / width;
    if (r >= 1) continue;
    const s = shift * (1 - r * r * (3 - 2 * r)) * (piece ? -1 : 1);
    return apply(end.K, apply(tx(s), apply(inv(end.K), p)));
  }
  return p;
}

/** For each of the pants, the cuffs of its hexagon that are twisted: `twist` slides along them. */
export const collarsOf = (st, hex) => hex.map((h, i) => h.end.flatMap((end, j) => {
  const shift = st.cuts[st.pants[i][j].c].tw * end.len / 2;
  return shift ? [{ end, shift, width: Math.asinh(1 / Math.sinh(end.len / 2)) }] : [];
}));

/** A mesh of the sheet in the domain's Poincaré disc: radius 1, y up. */
export function meshUv(point, { U, piece }) {
  const out = new Float32Array(2 * piece.length);
  for (let i = 0; i < piece.length; i++) {
    const p = point(U.subarray(3 * i, 3 * i + 3), piece[i]);
    out[2 * i] = p[0] / (1 + p[2]); out[2 * i + 1] = p[1] / (1 + p[2]);
  }
  return out;
}

/** The standard oo decomposition. A different cut can put the two ends of
 * one waist in separate pants, in which case this correspondence doesn't apply.
 * view is the absolute st.view for the texture. camera carries the current
 * Pattern view into that view. frames[pants][piece] locates all four hexagons. */
export function doubleDomain(model) {
  const { st, geo } = model || {};
  if (model?.kind !== 'H' || st.H !== 2 || st.pants.length !== 2) return null;
  const [a, b] = st.pants;
  if (a[0].c !== a[1].c || b[1].c !== b[2].c || a[2].c !== b[0].c) return null;
  const { hex } = geo, join = st.cuts[a[2].c].tw;
  // pants.js places the middle of seam 2 of the first hexagon at the
  // origin, heading along +x. In the flat tile the hinge heads along +y.
  const front = [0, -1, 0, 1, 0, 0, 0, 0, 1], back = [0, 1, 0, 1, 0, 0, 0, 0, 1];
  const over = geo.glueOf['0:2'];
  const frames = [[front, back], [mul(front, over), mul(back, join ? glue(hex[0], 2, hex[1], 0, -join) : over)]];
  const view = frames[st.root][0], camera = mul(view, inv(st.view));
  const W = handleWorld('h:oo'), unplace = inv(W.A);
  const halves = hex.map((h, i) => half(W.cell, h, i));
  const collars = collarsOf(st, hex);

  const l = [], w = [], corrected = [];
  function point(U, piece = 0) {
    const i = mdot(U, halves[0][4].n) >= 0 ? 0 : 1;
    const p = interpolate(halves[i], U, l, w, corrected);
    return apply(frames[i][piece], twist(p, collars[i], piece));
  }

  // Both entry points return Poincaré disc coordinates, radius 1 and y up.
  function fromTile(x, y) {
    return toDisc(point(apply(unplace, fromDisc(-Math.abs(x), y)), x > 0 ? 1 : 0));
  }
  return { view, camera, frames, point, fromTile, uv: (mesh) => meshUv(point, mesh) };
}
