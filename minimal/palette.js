import { apply, range } from './math.js';

export const COLORS = (
  '#0072B2 #D55E00 #009E73 #882E72 #E69F00 #56B4E9 #CC79A7 #8C6D1F ' +
  '#332288 #117733 #44AA99 #BB5566 #999933 #6699CC #994F00 #5D3A9B'
).split(' ');

// A list of colors as a constant of a shader.
const vec3 = (hex) => `vec3(${hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255)})`;
export const inkList = (name, hexes) => `const vec3 ${name}[${hexes.length}] = vec3[](${hexes.map(vec3)});`;

// Two successive tones of a jet.
const JET_INKS = [
  { deep: [0.05, 0.47, 0.95], light: [0.2, 0.78, 1] }, // azure
  { deep: [0.98, 0.3, 0.1], light: [1, 0.62, 0.16] }, // vermilion
  { deep: [0, 0.66, 0.46], light: [0.42, 0.88, 0.5] }, // emerald
  { deep: [0.58, 0.2, 0.86], light: [0.9, 0.38, 0.92] }, // violet
  { deep: [1, 0.7, 0.05], light: [1, 0.88, 0.36] }, // amber
  { deep: [0.04, 0.72, 0.86], light: [0.46, 0.94, 0.92] }, // cyan
  { deep: [0.96, 0.22, 0.5], light: [1, 0.56, 0.68] }, // rose
  { deep: [0.52, 0.76, 0.06], light: [0.82, 0.92, 0.3] }, // lime
];
// The inks of a symmetry with n colors, in the order of its action.
const sequences = ['0', '01', '012', '0642', '03642', '036142', '0361472', '03614725'];
export const palette = (n) => Array.from(sequences[n - 1], (i) => JET_INKS[i]);

// The ordinary palette follows feature order, even when the polygon starts
// at a different corner. Extra nozzles use the next unused ink.
export function featureSlots(features, count, size) {
  const used = new Set(),
    first = new Map();
  return range(count).map((i) => {
    const { fi = i, sub, kind } = features[i] ?? {};
    // On a crown, sub numbers different corners of the same feature.
    if (sub && kind !== 'corner' && first.has(fi)) return first.get(fi);
    let slot = fi % size;
    while (used.has(slot) && used.size < size) slot = (slot + 1) % size;
    used.add(slot);
    if (!first.has(fi)) first.set(fi, slot);
    return slot;
  });
}

export function jetPalette({ G, world, walls, features }, tc, jets, radius) {
  // An identity assignment (including a timing alone) keeps feature colors.
  const colored = tc.walls.some((w) => w.color || w.perm?.some((v, i) => v !== i));
  const inks = colored ? palette(tc.n) : JET_INKS;
  const slots = featureSlots(features, jets.length, inks.length);
  // A symmetry permutes the feature inks. It never assigns a single ink
  // to a whole cell. Prefer an invariant ink for a plume beside a mirror.
  const mirrors = walls.filter((w) => w.what.type === 'mirror');
  jets.forEach(([x, y], i) => {
    const f = 1 / (1 + (G.sgn * (x * x + y * y)) / 4);
    const p = apply(world, [x * f, y * f, 2 * f - 1]);
    const distance = ({ matrix }) => G.dist(p, apply(matrix, p)) / 2;
    const [near] = mirrors.toSorted((a, b) => distance(a) - distance(b));
    const perm = tc.walls[walls.indexOf(near)]?.perm;
    if (!perm || perm[slots[i]] === slots[i]) return;
    const { kind, order } = features[i] ?? {};
    const beside = kind === 'mirror' || (kind === 'corner' && isFinite(order)) || distance(near) < 2 * radius;
    const kept = perm.findIndex((v, k) => v === k);
    if (beside && kept >= 0) slots[i] = kept;
  });
  return {
    planes: colored ? tc.n : 1,
    inkA: inks.flatMap((ink) => ink.deep),
    inkB: inks.flatMap((ink) => ink.light),
    slots,
  };
}
