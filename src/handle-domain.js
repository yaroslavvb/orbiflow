// handle-domain.js — a printed surface with handles as one sheet in the Pattern's own disc: where each point of Unfold's tile
// lies in the pattern (double-domain.js: oo, triple-domain.js: ooo).
//
// Unfold's tile is made of a regular cell and its mirror image. The pattern's is made of right-angled hexagons, one front and
// one back for each pair of pants, whose sides follow the Lengths. A point goes from the one to the other in two steps:
//   1. onto the sheet as it lies at the Lengths the surface opens with, by one smooth map of the whole cell. (It depends on
//      nothing he changes, so a mesh takes it once.) Until Tue 22 Dec 2026 each hexagon had a map of its own from the regular cell
//      and two of them met in a kink along every waist, which the triangles of a mesh drew as a jagged line;
//   2. each hexagon of that sheet onto the same hexagon at the Lengths of now. Where he has moved none this is no step at all.
// A point keeps its place through the fold and on every density of the tile. Pure: no DOM, no WebGL.

import { apply, dist, inv, lineThrough, mdot, mul, tx, unitPt } from './hyp.js';
import { handleWorld } from './unfold-handle-cell.js';
import { defaultState, geometry } from './tree.js';

/** The edge a-b of a polygon of the sheet, n its normal to the inside, and the edge k of the polygon `verts` it goes to. */
function edgeOf(a, b, n, verts, k) {
  const A = verts[k], D = dist(A, verts[(k + 1) % verts.length]), d = dist(a, b);
  return { n, A, ratio: D / d, D, ch: Math.cosh(d), sh: Math.sinh(d) };
}
/** Every edge of the polygon `from`, counter-clockwise round `mid`, onto the edges of `to`. */
function polygonMap(from, to) {
  const mid = unitPt(from.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]));
  return from.map((a, k) => {
    const b = from[(k + 1) % from.length], n = lineThrough(a, b);
    return edgeOf(a, b, mdot(mid, n) >= 0 ? n : n.map((v) => -v), to, k);
  });
}

// Wachspress coordinates in the Klein polygon, in homogeneous form. With
// all angles right, a corner's weight is proportional to 1/(l_prev*l_next)
// where l = sinh(distance to a side). Multiply out the common denominator
// so points on lines and corners work too. No artificial interior diagonals.
export function interpolate(edges, U, l, w, corrected) {
  const n = edges.length;
  for (let j = 0; j < n; j++) l[j] = Math.max(0, mdot(U, edges[j].n));
  let total = 0;
  for (let j = 0; j < n; j++) {
    let p = 1;
    for (let k = 1; k < n - 1; k++) p *= l[(j + k) % n];
    total += w[j] = p;
  }
  if (!(total > 1e-30)) return unitPt(edges[0].A);
  for (let j = 0; j < n; j++) corrected[j] = w[j] /= total;
  // On a side only its two vertices contribute. Its weighted sum is a
  // point at atanh(b*sinh(d)/(a + b*cosh(d))) from the first vertex.
  // Give it the same fraction of arc length on the new side. Fade that
  // correction with the side's weight to keep the interior smooth.
  for (let j = 0; j < n; j++) {
    const e = edges[j], k = (j + 1) % n, a = w[j], b = w[k];
    if (!a || !b) continue;
    const s = e.ratio * Math.atanh(Math.min(1 - 1e-12, b * e.sh / (a + b * e.ch)));
    const A = Math.sinh(e.D - s), B = Math.sinh(s);
    const delta = (a + b) * (b * A - a * B) / (A + B);
    corrected[j] += delta; corrected[k] -= delta;
  }
  const p = [0, 0, 0];
  for (let j = 0; j < n; j++) {
    const { A } = edges[j], a = corrected[j];
    p[0] += a * A[0]; p[1] += a * A[1]; p[2] += a * A[2];
  }
  return unitPt(p);
}

// The two sides share the twist equally. Slide along the cuff inside its
// disjoint hyperbolic collar, fading to zero before the next cuff. Coordinates
// run the other way on the back sheet.
function twist(p, collars, piece) {
  for (const { end, shift, width } of collars) {
    const r = Math.abs(Math.asinh(mdot(p, end.n))) / width;
    if (r >= 1) continue;
    const s = shift * (1 - r * r * (3 - 2 * r)) * (piece ? -1 : 1);
    return apply(end.K, apply(tx(s), apply(inv(end.K), p)));
  }
  return p;
}
/** For each of the pants, the cuffs of its hexagon that are twisted: `twist` slides along them. */
const collarsOf = (st, hex) => hex.map((h, i) => h.end.flatMap((end, j) => {
  const shift = st.cuts[st.pants[i][j].c].tw * end.len / 2;
  return shift ? [{ end, shift, width: Math.asinh(1 / Math.sinh(end.len / 2)) }] : [];
}));

// The first hexagon's seam 2 lies through the origin, heading along +x (pants.js). In the flat tile the hinge heads along +y.
export const HINGE_FRONT = [0, -1, 0, 1, 0, 0, 0, 0, 1], HINGE_BACK = [0, 1, 0, 1, 0, 0, 0, 0, 1];

const sheets = new Map();
/**
 * The sheet of a surface at the Lengths it opens with, made once, in the disc of its own hinge. family: { key: Unfold's key
 * (h:oo), handles: [[pants, end, end]] the pair of pants and its two ends round each hole, frames(st, geo): where every
 * hexagon lies, front and back }.
 *   hexes   each pair of pants' hexagon on the front leaf (back: the way from there to its own coordinates); gates: the waists that
 *           part one pair of pants from the last of them
 *   place(U)  step 1: a point of Unfold's regular cell on that sheet
 *   mouth   the first handle's far end: the frame along its cuff
 */
export function openingSheet({ key, handles, frames }) {
  if (sheets.has(key)) return sheets.get(key);
  const V = handleWorld(key).cell.verts, st = defaultState([], handles.length), geo = geometry(st), F = frames(st, geo);
  const hexes = geo.hex.map((h, i) => h.verts.map((v) => apply(F[i][0], v)));
  const corners = handles.flatMap(([y, a, b]) => [hexes[y][2 * a], hexes[y][2 * a + 1], hexes[y][2 * b], hexes[y][2 * b + 1]]);
  const whole = polygonMap(V, corners), l = [], w = [], corrected = [];
  // (the waist of every pair of pants but the last is its end 2: its hexagon's side 4)
  const gates = hexes.slice(0, -1).map((h) => polygonMap(h, h)[4].n);
  const sheet = { hexes, back: F.map((f) => inv(f[0])), gates, mouth: mul(F[handles[0][0]][0], geo.hex[handles[0][0]].end[handles[0][2]].K), place: (U) => interpolate(whole, U, l, w, corrected) };
  sheets.set(key, sheet);
  return sheet;
}

/**
 * The domain of a model of that family.
 * view is the absolute st.view for the texture. camera carries the current
 * Pattern view into that view. frames[pants][piece] locates all the hexagons.
 *   at(P, piece)     step 2: a point of the opening sheet, in this disc
 *   point(U, piece)  both steps
 *   uv(mesh)         a mesh of the sheet in the Poincaré disc: radius 1, y up. mesh: { U, piece } and, where it has taken step 1, V
 */
export function handleDomain(model, family) {
  const { st, geo } = model, { hex } = geo, sheet = openingSheet(family), frames = family.frames(st, geo);
  const view = frames[st.root][0], camera = mul(view, inv(st.view)), collars = collarsOf(st, hex);
  const maps = sheet.hexes.map((h, i) => polygonMap(h, hex[i].verts)), { gates } = sheet, last = gates.length, l = [], w = [], corrected = [];
  // (a hexagon that stands as it opened is moved whole: no Length of it has changed, and no Twist)
  const whole = maps.map((sides, i) => (collars[i].length || sides.some((e) => Math.abs(e.ratio - 1) > 1e-12) ? null : frames[i].map((F) => mul(F, sheet.back[i]))));
  function at(P, piece = 0) {
    let i = 0;
    while (i < last && mdot(P, gates[i]) < 0) i++;
    return whole[i] ? apply(whole[i][piece], P) : apply(frames[i][piece], twist(interpolate(maps[i], P, l, w, corrected), collars[i], piece));
  }
  function uv({ U, V, piece }) {
    const from = V || U, out = new Float32Array(2 * piece.length);
    for (let i = 0; i < piece.length; i++) {
      const u = from.subarray(3 * i, 3 * i + 3), p = at(V ? u : sheet.place(u), piece[i]);
      out[2 * i] = p[0] / (1 + p[2]); out[2 * i + 1] = p[1] / (1 + p[2]);
    }
    return out;
  }
  return { view, camera, frames, at, point: (U, piece = 0) => at(sheet.place(U), piece), uv };
}
