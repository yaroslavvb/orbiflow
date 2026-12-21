// Colour the pants graph greedily, preferring the least-used colours.
import { apply } from '../math.js';
import { product } from './cell.js';

function coloring(pieces) {
  const hues = [],
    palette = [0, 1, 2, 3, 4, 5],
    used = palette.map(() => 0);
  for (const piece of pieces) {
    const taken = piece.ends.map((e) => hues[e.other?.id]);
    const choices = palette.filter((h) => !taken.includes(h));
    const hue = choices.sort((a, b) => used[a] - used[b])[0];
    hues.push(hue);
    used[hue]++;
  }
  return hues;
}

// Clip a convex region in the Klein disk to the side n·p ≤ 0.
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

function touchesDisk(poly) {
  // At a cusp an infinite family can meet the cell at one ideal point.
  // Ignore intersections confined to the rim.
  return poly.some(([x, y], i) => {
    const [u, v] = poly[(i + 1) % poly.length],
      dx = u - x,
      dy = v - y;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x + t * dx, y + t * dy) < 1 - 1e-9;
  });
}

export function quotient(pieces, root, faces) {
  if (pieces.length < 2) return { homeHue: 0, cuts: [] };
  const hue = coloring(pieces),
    cuts = [];
  const box = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const cell = faces.reduce((poly, m) => clip(poly, [m[2], m[5], m[8] - 1]), box);
  const queue = [{ ...root, hand: 1 }],
    seen = new Set();
  for (const { id, hand, map } of queue) {
    const piece = pieces[id];
    const [x, y, z] = apply(map, piece.center);
    const key = [id, hand, Math.round((x / z) * 1e6), Math.round((y / z) * 1e6)].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 4096) throw Error('Cannot trace these cuts through the cell.');
    // Two half-turns may squeeze a piece onto a segment. Give its
    // coincident sides a tiny width, so only segments touching the
    // cell can extend this walk to another copy of a neighbouring piece.
    const part = piece.sides.reduce((poly, n) => {
      const side = apply(map, n);
      if (piece.flat) side[2] += 1e-9;
      return clip(poly, side);
    }, cell);
    if (!touchesDisk(part)) continue;
    for (const step of piece[hand]) {
      queue.push({ ...step, map: product(map, step.map) });
      if (piece.flat || step.id === id || !step.edge) continue;
      const [x, y, z] = apply(map, step.edge.inside);
      if (z <= 0 || cuts.some(([a, b, c]) => Math.hypot(a - x, b - y, c + z) < 1e-6)) continue;
      cuts.push([x, y, -z, hue[id]]);
    }
  }
  // Assign outer regions last so the farthest cut wins.
  return { homeHue: hue[root.id], cuts: cuts.sort((a, b) => b[2] - a[2]) };
}
