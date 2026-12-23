// sewn-places.mjs — of a painted figure (src/skin-sheet.js), for the checks of what it wears: where it reads its print on either side of the seams of its sheet, and its ends that run on for ever.
import { makeModel, parseSignature } from '../../../src/model.js';
import { wornShape } from '../../../src/skin-sheet.js';
import { sewnPairs } from '../../../test/_skin-helpers.js';

/** Pairs of places, each two one point of the surface: [[x, y], [x, y]] in the mesh's own flat picture (its uv). */
export function sewnPlaces(sig, most) {
  const shape = wornShape(makeModel(parseSignature(sig))), { uv } = shape.mesh.at(1), at = (i) => [uv[2 * i], uv[2 * i + 1]];
  return sewnPairs(shape, most).map(([a, b]) => [at(a), at(b)]);
}

/** The ends of the painted figure that run on for ever, as places of the figure: for each, `at` shares of the way out along its axis. */
export function endPlaces(sig, at) {
  const { ends } = wornShape(makeModel(parseSignature(sig)));
  return ends.map((e) => { const l = e.way.reduce((s, x) => s + x * x, 0); return at.map((t) => e.at.map((x, k) => x + (e.way[k] / l) * t)); });
}
