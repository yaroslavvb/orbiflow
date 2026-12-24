// handle-domain.js — a printed surface with handles as one sheet in the Pattern's own disc: where each point of Unfold's tile
// lies in the pattern (double-domain.js: oo, triple-domain.js: ooo).
//
// Unfold's tile is made of a regular cell and its mirror image. The pattern's is made of right-angled hexagons, one front and
// one back for each pair of pants, whose sides follow the Lengths. A point goes from the one to the other in two steps:
//   1. onto the sheet as it lies at the Lengths the surface opens with, by one smooth map of the whole cell. (It depends on
//      nothing he changes, so a mesh takes it once.) Until Tue 22 Dec 2026 each hexagon had a map of its own from the regular cell
//      and two of them met in a kink along every waist, which the triangles of a mesh drew as a jagged line;
//   2. each hexagon of that sheet onto the same hexagon at the Lengths of now, and along its twisted ends by the Twists. Where he
//      has moved none this is no step at all, and a hexagon with a Twist alone keeps its places but near that end.
// A point keeps its place through the fold and on every density of the tile. Pure: no DOM, no WebGL.
//
// A slider asks for step 2 in every frame, of some 15,000 points. (On Wed 23 Dec 2026 his laptop lost 64 pictures in 74 seconds of
// sliders on ooo, and this step was the dearest of a frame's script: more than a third of it, and four fifths of that a map from
// a hexagon onto itself, for a Twist changes no Length.) So a mesh keeps what of the step stays the same (onOpening).

import { apply, applyInto, dist, inv, lineThrough, mdot, mul, unitPt } from './hyp.js';
import { handleWorld } from './unfold-handle-cell.js';
import { defaultState, geometry } from './tree.js';

/** The edge a-b of a polygon of the sheet, n its normal to the inside, and the edge k of the polygon `verts` it goes to. */
function edgeOf(a, b, n, verts, k) {
  const A = verts[k], D = dist(A, verts[(k + 1) % verts.length]), d = dist(a, b);
  return { n, A, ratio: D / d, E: Math.exp(D), ch: Math.cosh(d), sh: Math.sinh(d) };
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
/**
 * What a point U of a polygon brings to its place in any other: its shares of the corners, from w[o] on, and how far along each
 * side it lies, in the side's own length, from along[o] on. edges: the polygon's sides (polygonMap), wherever they go.
 */
function sharesOf(edges, U, w, along, o) {
  const n = edges.length;
  let total = 0;
  for (let j = 0; j < n; j++) dists[j] = Math.max(0, mdot(U, edges[j].n));
  for (let j = 0; j < n; j++) {
    let p = 1;
    for (let k = 1; k < n - 1; k++) p *= dists[(j + k) % n];
    total += w[o + j] = p;
  }
  // (nothing to tell the corners by: the first)
  if (!(total > 1e-30)) { for (let j = 0; j < n; j++) w[o + j] = j ? 0 : 1; total = 1; }
  for (let j = 0; j < n; j++) w[o + j] /= total;
  // On a side only its two vertices contribute. Its weighted sum is a
  // point at atanh(b*sinh(d)/(a + b*cosh(d))) from the first vertex.
  for (let j = 0; j < n; j++) {
    const e = edges[j], a = w[o + j], b = w[o + (j + 1) % n];
    along[o + j] = a && b ? Math.atanh(Math.min(1 - 1e-12, b * e.sh / (a + b * e.ch))) : 0;
  }
}
/** Its place in the polygon that the edges go to, into p. */
function mixInto(p, edges, w, along, o) {
  const n = edges.length;
  for (let j = 0; j < n; j++) corrected[j] = w[o + j];
  // Give it the same fraction of arc length on the new side. Fade that
  // correction with the side's weight to keep the interior smooth.
  for (let j = 0; j < n; j++) {
    const e = edges[j], k = (j + 1) % n, a = w[o + j], b = w[o + k];
    if (!a || !b) continue;
    // (s along the new side, of D in all: twice sinh(D - s), and twice sinh s)
    const q = Math.exp(e.ratio * along[o + j]), A = e.E / q - q / e.E, B = q - 1 / q;
    const delta = (a + b) * (b * A - a * B) / (A + B);
    corrected[j] += delta; corrected[k] -= delta;
  }
  let x = 0, y = 0, z = 0;
  for (let j = 0; j < n; j++) {
    const { A } = edges[j], a = corrected[j];
    x += a * A[0]; y += a * A[1]; z += a * A[2];
  }
  const one = unitPt([x, y, z]);
  p[0] = one[0]; p[1] = one[1]; p[2] = one[2];
  return p;
}
const dists = [], corrected = [];
// The shares of one point alone, of twelve corners at the most (ooo's cell). In typed arrays, as a mesh's are: given plain ones here,
// sharesOf had to be compiled anew in the first frame of a Length.
const lone = { w: new Float64Array(12), along: new Float64Array(12) };
/** One point alone from a polygon onto another. */
function interpolate(edges, U) {
  sharesOf(edges, U, lone.w, lone.along, 0);
  return mixInto([0, 0, 0], edges, lone.w, lone.along, 0);
}

// The two sides share the twist equally. Slide along the cuff inside its
// disjoint hyperbolic collar, fading to zero before the next cuff. Coordinates
// run the other way on the back sheet.
function twist(p, collars, piece) {
  for (const { n, K, back, shift, width, reach } of collars) {
    const d = mdot(p, n);
    if (Math.abs(d) >= reach) continue;
    const r = Math.abs(Math.asinh(d)) / width, q = Math.exp(shift * (1 - r * r * (3 - 2 * r)) * (piece ? -1 : 1)), ch = (q + 1 / q) / 2, sh = (q - 1 / q) / 2;
    // (in the cuff's own frame, along it)
    applyInto(p, back, p);
    const x = p[0], z = p[2];
    p[0] = x * ch + z * sh; p[2] = x * sh + z * ch;
    return applyInto(p, K, p);
  }
  return p;
}
/** For each of the pants, the cuffs of its hexagon that are twisted: `twist` slides along them. */
const collarsOf = (st, hex) => hex.map((h, i) => h.end.flatMap(({ n, K, len }, j) => {
  const shift = st.cuts[st.pants[i][j].c].tw * len / 2, reach = 1 / Math.sinh(len / 2);
  return shift ? [{ n, K, back: inv(K), shift, width: Math.asinh(reach), reach }] : [];
}));

// The first hexagon's seam 2 lies through the origin, heading along +x (pants.js). In the flat tile the hinge heads along +y.
export const HINGE_FRONT = [0, -1, 0, 1, 0, 0, 0, 0, 1], HINGE_BACK = [0, 1, 0, 1, 0, 0, 0, 0, 1];

const sheets = new Map();
/**
 * The sheet of a surface at the Lengths it opens with, made once, in the disc of its own hinge. family: { key: Unfold's key
 * (h:oo), handles: [[pants, end, end]] the pair of pants and its two ends round each hole, frames(st, geo): where every
 * hexagon lies, front and back }.
 *   hexes   each pair of pants' hexagon on the front leaf (back: the way from there to its own coordinates; sides: its sides)
 *   hexAt(P)  the hexagon a point of the sheet lies on: a waist parts each pair of pants from the last of them
 *   place(U)  step 1: a point of Unfold's regular cell on that sheet
 *   mouth   the first handle's far end: the frame along its cuff
 */
export function openingSheet({ key, handles, frames }) {
  if (sheets.has(key)) return sheets.get(key);
  const V = handleWorld(key).cell.verts, st = defaultState([], handles.length), geo = geometry(st), F = frames(st, geo);
  const hexes = geo.hex.map((h, i) => h.verts.map((v) => apply(F[i][0], v))), sides = hexes.map((h) => polygonMap(h, h));
  const corners = handles.flatMap(([y, a, b]) => [hexes[y][2 * a], hexes[y][2 * a + 1], hexes[y][2 * b], hexes[y][2 * b + 1]]);
  const whole = polygonMap(V, corners);
  // (the waist of every pair of pants but the last is its end 2: its hexagon's side 4)
  const last = hexes.length - 1, hexAt = (P) => { let i = 0; while (i < last && mdot(P, sides[i][4].n) < 0) i++; return i; };
  const sheet = { hexes, sides, back: F.map((f) => inv(f[0])), hexAt, mouth: mul(F[handles[0][0]][0], geo.hex[handles[0][0]].end[handles[0][2]].K), place: (U) => interpolate(whole, U) };
  sheets.set(key, sheet);
  return sheet;
}

/**
 * A mesh of Unfold's cell, { n, U, piece }, laid on the opening sheet, with all that no Length and no Twist changes:
 *   V          its points there (step 1);   hex  the hexagon each lies on
 *   shares(h)  what each point of hexagon h brings to step 2, { w, along } (sharesOf), six of each to a point. Made as the first
 *              Length of that hexagon moves: for all of ooo at once it made that one frame the longest of the slide
 */
export function onOpening(mesh, { place, hexAt, sides }) {
  const { n, U } = mesh, V = new Float64Array(3 * n), hex = new Uint8Array(n), at = (from, i) => from.subarray(3 * i, 3 * i + 3);
  for (let i = 0; i < n; i++) { V.set(place(at(U, i)), 3 * i); hex[i] = hexAt(at(V, i)); }
  const made = { w: new Float64Array(6 * n), along: new Float64Array(6 * n) }, has = [];
  function shares(h) {
    if (!has[h]) for (let i = 0; i < n; i++) if (hex[i] === h) sharesOf(sides[h], at(V, i), made.w, made.along, 6 * i);
    has[h] = true;
    return made;
  }
  return Object.assign(mesh, { V, hex, shares });
}

/**
 * The domain of a model of that family.
 * view is the absolute st.view for the texture. camera carries the current
 * Pattern view into that view. frames[pants][piece] locates all the hexagons.
 *   point(U, piece)  a point of Unfold's cell on that leaf, in this disc
 *   uv(mesh)         a mesh of the cell in the Poincaré disc: radius 1, y up. One that lies on the opening sheet (onOpening) is not laid there again
 *   places(mesh)     the same as vectors, in full: three numbers a point
 */
export function handleDomain(model, family) {
  const { st, geo } = model, { hex } = geo, sheet = openingSheet(family), frames = family.frames(st, geo);
  const view = frames[st.root][0], camera = mul(view, inv(st.view)), collars = collarsOf(st, hex);
  const maps = sheet.hexes.map((h, i) => polygonMap(h, hex[i].verts));
  // (its Lengths as they were: it is moved whole, and where it has no Twist either, right to its place)
  const still = maps.map((sides) => sides.every((e) => Math.abs(e.ratio - 1) <= 1e-12));
  const whole = maps.map((_, i) => (still[i] && !collars[i].length ? frames[i].map((F) => mul(F, sheet.back[i])) : null));
  /** Step 2: a point p of the hexagon i, on that leaf, goes from the opening sheet to this disc. o: where its shares begin. */
  function carry(p, i, piece, shares, o) {
    if (whole[i]) return applyInto(p, whole[i][piece], p);
    if (still[i]) applyInto(p, sheet.back[i], p); else mixInto(p, maps[i], shares.w, shares.along, o);
    return applyInto(p, frames[i][piece], twist(p, collars[i], piece));
  }
  function point(U, piece = 0) {
    const P = sheet.place(U), i = sheet.hexAt(P);
    sharesOf(maps[i], P, lone.w, lone.along, 0);
    return carry(P, i, piece, lone, 0);
  }
  function each(mesh, put) {
    const { V, hex: on, piece, shares } = mesh.V ? mesh : onOpening({ ...mesh }, sheet), p = [0, 0, 0];
    let brought = null;
    still.forEach((stands, h) => { if (!stands) brought = shares(h); });
    for (let i = 0; i < piece.length; i++) {
      p[0] = V[3 * i]; p[1] = V[3 * i + 1]; p[2] = V[3 * i + 2];
      carry(p, on[i], piece[i], brought, 6 * i);
      put(p, i);
    }
  }
  function uv(mesh) {
    const out = new Float32Array(2 * mesh.piece.length);
    each(mesh, (p, i) => { out[2 * i] = p[0] / (1 + p[2]); out[2 * i + 1] = p[1] / (1 + p[2]); });
    return out;
  }
  function places(mesh) {
    const out = new Float64Array(3 * mesh.piece.length);
    each(mesh, (p, i) => { out[3 * i] = p[0]; out[3 * i + 1] = p[1]; out[3 * i + 2] = p[2]; });
    return out;
  }
  return { view, camera, frames, point, uv, places };
}
