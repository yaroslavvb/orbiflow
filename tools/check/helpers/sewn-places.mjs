// sewn-places.mjs — where a painted figure (src/skin-sheet.js) reads its print on either side of the seams of its sheet, for the checks of what it wears.
import { makeModel, parseSignature } from '../../../src/model.js';
import { wornShape } from '../../../src/skin-sheet.js';
import { sewnPairs } from '../../../test/_skin-helpers.js';

/** Pairs of places, each two one point of the surface: [[x, y], [x, y]] in the mesh's own flat picture (its uv). */
export function sewnPlaces(sig, most) {
  const shape = wornShape(makeModel(parseSignature(sig))), { uv } = shape.mesh.at(1), at = (i) => [uv[2 * i], uv[2 * i + 1]];
  return sewnPairs(shape, most).map(([a, b]) => [at(a), at(b)]);
}
