// Color the pants graph greedily, preferring the least-used colors.
import { apply, clamp, near } from '../../math.js';
import { beside } from './group.js';

function coloring(pieces) {
  const hues = [];
  const uses = (hue) => hues.filter((h) => h === hue).length;
  for (const { ends } of pieces) {
    const taken = ends.map((e) => hues[e.other?.id]);
    const free = [0, 1, 2, 3, 4, 5].filter((h) => !taken.includes(h));
    hues.push(free.sort((a, b) => uses(a) - uses(b))[0]);
  }
  return hues;
}

// Clip a convex region in the Klein disc to the side n·p ≤ 0.
// This test includes the finite parts of cells at ideal vertices.
function clip(poly, [x, y, z]) {
  const out = [];
  const distance = ([u, v]) => x * u + y * v - z;
  let a = poly.at(-1);
  for (const b of poly) {
    const s = distance(a),
      t = distance(b);
    if (s > 0 !== t > 0) {
      const r = s / (s - t);
      out.push([a[0] + r * (b[0] - a[0]), a[1] + r * (b[1] - a[1])]);
    }
    if (t <= 0) out.push(b);
    a = b;
  }
  return out;
}

function touchesDisc(poly) {
  // At a cusp an infinite family can meet the cell at one ideal point.
  // Ignore intersections confined to the rim.
  return poly.some(([x, y], i) => {
    const [u, v] = poly[(i + 1) % poly.length],
      dx = u - x,
      dy = v - y;
    const t = clamp(-(x * dx + y * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(x + t * dx, y + t * dy) < 1 - 1e-9;
  });
}

export function cutsOf(pieces, base, faces) {
  if (pieces.length < 2) return {};
  const hue = coloring(pieces),
    cuts = [];
  const box = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const cell = faces.reduce((poly, m) => clip(poly, [m[2], m[5], m[8] - 1]), box);
  const queue = [base],
    seen = new Set();
  for (const copy of queue) {
    const { piece, hand, map } = copy,
      { id, flat } = piece;
    const [x, y, z] = apply(map, piece.center);
    const key = [id, hand, Math.round((x / z) * 1e6), Math.round((y / z) * 1e6)].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 4096) throw Error('Cannot trace these cuts through the cell.');
    // Two half-turns may squeeze a piece onto a segment. Give its
    // coincident sides a tiny width, so only segments touching the
    // cell can extend this walk to another copy of a neighboring piece.
    const part = piece.sides.reduce((poly, n) => {
      const side = apply(map, n);
      if (flat) side[2] += 1e-9;
      return clip(poly, side);
    }, cell);
    if (!touchesDisc(part)) continue;
    for (const next of beside(copy)) {
      queue.push(next);
      if (flat || next.piece === piece || !next.edge) continue;
      const [u, v, w] = apply(map, next.edge.inside),
        plane = [u, v, -w];
      if (w > 0 && !cuts.some((cut) => near(plane, cut, 1e-6))) cuts.push([...plane, hue[id]]);
    }
  }
  // Assign outer regions last so the farthest cut wins.
  return { homeHue: hue[base.piece.id], cuts: cuts.sort((a, b) => b[2] - a[2]) };
}
