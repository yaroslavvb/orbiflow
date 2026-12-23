// From the glued pieces to the faces of the cell. A generator of the group is a loop in
// the gluing graph, which goes out by one route and comes back by the chosen one. The
// two sheets of a piece are two vertices of that graph, even for one pair of pants. A
// final reflection accounts for a doubled boundary.
import { apply, flip, minus, sum, times } from '../../math.js';
import { innermost } from './pieces.js';
import { H, inverse, product, regular } from './plane.js';

// Choose a basepoint on the front of one piece, in a doubled collar about a
// cone or else in the middle of the core.
export function basepoint(pieces) {
  const solid = pieces.filter((p) => !p.flat);
  const piece =
    solid.find((p) => p.twin && p.ends[0].order) ??
    innermost(solid.filter((p) => p.core)) ??
    pieces.find((p) => p.core) ??
    solid[0];
  const { center, vertices, flat } = piece;
  // These barycentric weights are part of the saved-view convention.
  // An asymmetric basepoint avoids nontrivial stabilizers.
  const toward = (p) => minus(p, center);
  const [x, y, z] = times(0.137, toward(vertices[0]));
  const b = vertices[Math.floor(vertices.length / 2)];
  const offset = flat ? [x, 0.15, z] : sum([x, y, z], times(0.059, toward(b)));
  return { piece, hand: 1, map: inverse(H.lift(H.norm(sum(center, offset)))) };
}

// The neighbors of a copy of a sheet, across each of its sides.
export const beside = ({ piece, hand, map }) =>
  piece[hand].map((step) => ({ ...step, map: product(map, step.map) }));

// Choose nearby lifts first to avoid cancellations along long cuffs.
export function loops(base, doubled) {
  const lifts = new Map();
  const copies = [base];
  const group = [];
  const height = ({ piece, map }) => apply(map, piece.center)[2];
  while (copies.length) {
    const copy = copies.pop();
    const { piece, hand, map } = copy;
    const sheet = piece[hand];
    const first = lifts.get(sheet);
    if (first) {
      group.push(product(map, inverse(first)));
      continue;
    }
    lifts.set(sheet, map);
    copies.push(...beside(copy));
    copies.sort((a, b) => height(b) - height(a));
  }
  if (doubled) {
    const { piece, map } = base;
    const other = piece.twin ? product(map, flip(-1, 1)) : lifts.get(piece[-1]);
    group.push(product(other, inverse(map)));
  }
  return group;
}

// The wall between O and gO is a chord ux+vy=r of the Klein disc. Keep its
// exact interval there, including cusps.
function chord(matrix) {
  const m = regular(matrix);
  const s = Math.hypot(m[2], m[5]);
  return { m, u: m[2] / s, v: m[5] / s, r: s / (1 + m[8]) };
}

function visible(line, others) {
  const { u, v, r } = line;
  let hi = Math.sqrt(2 / (1 + line.m[8]));
  let lo = -hi;
  for (const side of others) {
    if (side === line) continue;
    const slope = u * side.v - v * side.u;
    const gap = side.r - r * (u * side.u + v * side.v);
    if (slope > 1e-12) hi = Math.min(hi, gap / slope);
    else if (slope < -1e-12) lo = Math.max(lo, gap / slope);
    else if (gap < -1e-10) return false;
    if (lo + 1e-8 >= hi) return false;
  }
  return true;
}

// The same chord can arrive from two words, including a long word
// followed by its inverse. Tighten the tolerance near the ideal boundary.
const same = (a) => (b) => {
  const scale = Math.max(a.m[8], b.m[8]);
  const eps = Math.max(1e-8, 1e-6 / Math.sqrt(scale));
  return Math.hypot(a.u - b.u, a.v - b.v) < eps && Math.abs(a.r - b.r) < eps;
};
function refine(current, candidates) {
  const lines = current.slice();
  candidates.sort((a, b) => a[8] - b[8]);
  for (const m of candidates) {
    // Discard numerical residues of relations before dividing by the
    // displacement. This cut-off also bounds the smallest resolvable cell.
    if (!(m[8] > 1 + 1e-6)) continue;
    const line = chord(m);
    if (!lines.some(same(line)) && visible(line, lines)) lines.push(line);
  }
  const boundary = lines.filter((line) => visible(line, lines));
  // A side and its mate are required together, even when a near-zero
  // overlap made just one of them survive the visibility tolerance.
  for (const line of boundary.slice()) {
    const mate = chord(inverse(line.m));
    if (!boundary.some(same(mate))) boundary.push(mate);
  }
  return boundary;
}

// Bring a frame to its image nearest the basepoint. A saved view can be 40 away, and
// there the fold of the camera has lost its digits.
export function descend(matrix, faces) {
  for (let steps = 0; steps < 256; steps++) {
    const heights = faces.map((m) => m[8] * matrix[8] - m[2] * matrix[2] - m[5] * matrix[5]);
    const lowest = Math.min(...heights);
    if (lowest >= matrix[8] * (1 - 1e-9)) return regular(matrix);
    matrix = product(inverse(faces[heights.indexOf(lowest)]), matrix);
  }
  throw Error('Could not locate this view in the hyperbolic cell.');
}

// Close the sides under pairwise products. A long original loop can
// disappear behind shorter ones before its remaining syllables have
// become sides. Feed its reduced remainder back into the construction.
export function dirichlet(group) {
  const both = group.flatMap((g) => [g, inverse(g)]);
  let sides = refine([], both);
  for (let pass = 0; pass < 40; pass++) {
    if (!sides.length || sides.length > 256) break;
    const faces = sides.map((s) => s.m);
    const remainders = group.map((g) => descend(g, faces));
    const products = faces.flatMap((a) => faces.map((b) => product(a, b)));
    const next = refine(sides, [...remainders, ...products]);
    if (sides.length === next.length && next.every((s) => sides.some(same(s))))
      return faces.sort((a, b) => a[8] - b[8] || Math.atan2(a[5], a[2]) - Math.atan2(b[5], b[2]));
    sides = next;
  }
  throw Error('Could not construct a finite set of hyperbolic cell sides.');
}
