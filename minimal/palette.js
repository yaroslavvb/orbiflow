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

// Whether a wall moves some ink. An identity assignment, or a timing alone,
// keeps them all.
export const recolors = ({ perm }) => perm.some((v, i) => v !== i);

// The features take the inks in turn, in the order of the symbol. A symmetry
// permutes these inks and never assigns a single one to a whole cell.
export function jetPalette({ features }, tc, jets) {
  const colored = tc.walls.some(recolors),
    inks = colored ? palette(tc.n) : JET_INKS;
  const slots = jets.map(({ feature, own, beside }) => {
    const slot = (features.indexOf(feature) + own) % inks.length,
      perm = colored && tc.walls[beside]?.perm;
    // A plume beside a mirror prefers an ink that the mirror keeps.
    if (!perm || perm[slot] === slot) return slot;
    const kept = perm.findIndex((v, i) => v === i);
    return kept < 0 ? slot : kept;
  });
  return {
    planes: colored ? tc.n : 1,
    inkA: inks.flatMap((ink) => ink.deep),
    inkB: inks.flatMap((ink) => ink.light),
    slots,
  };
}
