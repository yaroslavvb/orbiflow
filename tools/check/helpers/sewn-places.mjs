// sewn-places.mjs — of a painted figure (src/skin-sheet.js), for the checks of what it wears: where it reads its print on either side of the seams of its sheet, and its ends that run on for ever.
import { makeModel, parseSignature } from '../../../src/model.js';
import { wornShape } from '../../../src/skin-sheet.js';
import { sewnPairs } from '../../../test/_skin-helpers.js';

/**
 * Pairs of places of the figure that stands on the page now, each two one point of the surface: [[x, y], [x, y]] in its mesh's own flat picture (its uv). None where no figure wears a picture.
 * They are asked of the page's own mesh. (One was made here until Thu 24 Dec 2026. The middle of a sheet is looked for by steps toward its farthest point, and on one as even as `of` has now two of them
 * are as far: Node took the one and Chrome the other, the two sheets had their middles 0.02 apart, and the Jets seemed broken along seams that were whole.)
 */
export async function sewnPlaces(page, most) {
  const mesh = await page.evaluate(() => { const s = window.orbiflow.stage.printSampling()?.frame.shape; if (!s) return null; const { pos, uv, tile } = s.mesh.at(1); return { pos: [...pos], uv: [...uv], tile: [...tile] }; });
  if (!mesh) return [];
  const at = (i) => [mesh.uv[2 * i], mesh.uv[2 * i + 1]];
  return sewnPairs({ mesh: { at: () => mesh } }, most).map(([a, b]) => [at(a), at(b)]);
}

/** The ends of the painted figure that run on for ever, as places of the figure: for each, `at` shares of the way out along its axis. */
export function endPlaces(sig, at) {
  const { ends } = wornShape(makeModel(parseSignature(sig)));
  return ends.map((e) => { const l = e.way.reduce((s, x) => s + x * x, 0); return at.map((t) => e.at.map((x, k) => x + (e.way[k] / l) * t)); });
}
