import { apply, det, geometry, I3, mul } from './geometry.js';

export const COLORS = (
  '0072B2 D55E00 009E73 882E72 E69F00 56B4E9 CC79A7 8C6D1F ' +
  '332288 117733 44AA99 BB5566 999933 6699CC 994F00 5D3A9B'
)
  .split(' ')
  .map((x) => '#' + x);

// Two successive tones of a jet. Store the menu palette as hundredths.
export const JET_INKS = [
  ['azure', 5, 47, 95, 20, 78, 100],
  ['vermilion', 98, 30, 10, 100, 62, 16],
  ['emerald', 0, 66, 46, 42, 88, 50],
  ['violet', 58, 20, 86, 90, 38, 92],
  ['amber', 100, 70, 5, 100, 88, 36],
  ['cyan', 4, 72, 86, 46, 94, 92],
  ['rose', 96, 22, 50, 100, 56, 68],
  ['lime', 52, 76, 6, 82, 92, 30],
].map(([name, ...v]) => ({ name, a: v.slice(0, 3).map((c) => c / 100), b: v.slice(3).map((c) => c / 100) }));
const sequences = ['0', '01', '012', '0642', '03642', '036142', '0361472', '03614725'];
export function tcInk(n, i) {
  const order = sequences[n - 1];
  return JET_INKS[order[((i % n) + n) % n]];
}
export function clockInk(n, i) {
  const { a, b } = tcInk(Math.max(n, 2), i);
  return a.map((v, k) => 0.3 * v + 0.7 * b[k]);
}

function tcMirrorBeside({ kind, mirrors }, p) {
  const g = geometry(kind);
  let best;
  for (const { vi, M } of mirrors) {
    const dist = g.dist(p, apply(M, p)) / 2;
    if (!best || dist < best.dist) best = { dist, vi };
  }
  return best;
}

export const rgb = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255);
export const paper = 'vec3(19.,19.,23.) / 255.';

// The ordinary palette follows feature order, even when the polygon starts
// at a different corner. Extra nozzles use the next unused ink.
export function featureSlots(features, count, size) {
  const used = new Set(),
    first = new Map();
  return Array.from({ length: count }, (_, i) => {
    const { fi = i, sub, kind } = features[i] ?? {};
    // On a crown, sub numbers different corners of the same feature.
    if (sub && kind !== 'corner' && kind !== 'ideal-corner' && first.has(fi)) return first.get(fi);
    let slot = ((fi % size) + size) % size;
    if (used.size < size) while (used.has(slot)) slot = (slot + 1) % size;
    used.add(slot);
    if (!first.has(fi)) first.set(fi, slot);
    return slot;
  });
}

export function jetPalette(scene, tc, jets, radius) {
  // An identity assignment (including a timing alone) keeps feature colours.
  const colored = tc.walls.some((w) => w.color || w.perm?.some((v, i) => v !== i));
  const planes = colored ? tc.n : 1;
  const inks = colored ? Array.from({ length: tc.n }, (_, i) => tcInk(tc.n, i)) : JET_INKS;
  const inkA = inks.flatMap((k) => k.a),
    inkB = inks.flatMap((k) => k.b);
  const slots = featureSlots(scene.features, jets.length, inks.length);
  if (!colored) return { planes, inkA, inkB, slots };

  // A symmetry permutes the feature inks. It never assigns a single ink
  // to a whole cell. Prefer an invariant ink for a plume beside a mirror.
  const mirrors = scene.walls.flatMap(({ matrix: M }, vi) =>
    det(M) < 0 && mul(M, M).every((x, i) => Math.abs(x - I3[i]) < 1e-6) ? [{ M, vi }] : [],
  );
  jets.forEach(([x, y], i) => {
    const f = 1 / (1 + (scene.G.sgn * (x * x + y * y)) / 4);
    const p = apply(scene.world, [x * f, y * f, 2 * f - 1]);
    const near = tcMirrorBeside({ kind: scene.kind, mirrors }, p);
    const kind = scene.features[i]?.kind;
    if (!near || (kind !== 'corner' && kind !== 'mirror' && near.dist >= 2 * radius)) return;
    const perm = tc.walls[near.vi].perm;
    if (perm && perm[slots[i]] !== slots[i]) {
      const fixed = perm.findIndex((v, k) => v === k);
      if (fixed >= 0) slots[i] = fixed;
    }
  });
  return { planes, inkA, inkB, slots };
}
