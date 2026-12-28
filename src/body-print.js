// body-print.js — a cut body dressed in the live print, as the printed pass draws a mesh: in parts, each told where the way of its places begins.
//
// The Surface asks a print that is a rule (the Quotient, the Pants: skin-print.js) for each of its pixels. skinParts gets a mesh ready for that from its places in one
// sheet: it looks for the hexagon that each triangle lies in, and sorts the triangles by it. A cut body (body-cut.js) is in such parts already, and its points are
// told in the frames of their hexagons (body-map.js, inHexagons), where numbers are short. So a step of a slider asks for no sheet and sorts nothing: the places in
// their hexagons are the ones the card wants, and each hexagon has one beginning.
//
// Pure: no DOM, no WebGL.
//
//   dressed(cut, model, rule, places, worth) -> { tri, places, parts, cuffs }
//        parts   [{ part, first, count, start, own }], as gl3-printed.js draws them (drawParts): the triangles that wear the print. tri is cut.tri itself, and all have their
//                places in one row, three numbers a point (part: 0). own: from the hexagon's frame to the model's home frame, where this very one lies: with `worth` (body-places.js, standOn) on the copy whose colours the
//                shape has there, for the scrolls that a shape works out for itself (skin-scrolls.js). A rule looks the same on every copy, and begins on the nearest
//        cuffs   the same for the cuffs, each with its side (cut.sides). They are white; what lies under them is there for a cuff that comes and goes softly
//        rule    skinPrint(asItStands(model), …), of the model as it stands (body-map.js: while a slider is dragged its geometry is put off); places: the row of the step before, to be filled again (none, or another body's: there is a new one)

import { mul } from './hyp.js';
import { asItStands, inHexagons, standOn } from './body-map.js';
import { skinStart } from './skin-print.js';

/** The triangles of a hexagon, those together that are told by one copy of it: [{ from, count, M }], M where that stands. The sheet has a hexagon on several tiles, and under "Time + Color" each goes by a copy with its own colours. */
function runsOf({ triTile }, { from, count }, lies) {
  const runs = [];
  for (let j = from; j < from + count; j++) {
    const last = runs.at(-1);
    if (last && (triTile[j] === triTile[j - 1] || lies(triTile[j]).every((v, i) => v === last.M[i]))) last.count++; else runs.push({ from: j, count: 1, M: lies(triTile[j]) });
  }
  return runs;
}
export function dressed(cut, model, rule, places = null, worth = null) {
  model = asItStands(model);
  if (places?.length !== 3 * cut.n) places = new Float32Array(3 * cut.n);
  const { at, home } = standOn(cut, model), lies = worth && standOn(cut, model, false, worth).at, starts = new Map(), all = cut.hexagons.flatMap((H) => {
    const { side, y, par, tile } = H, key = 2 * y + par;
    if (!starts.has(key)) starts.set(key, skinStart(rule, mul(home, at(tile)), model.geo.hex[y].centre));
    return (lies ? runsOf(cut, H, lies) : [{ ...H, M: at(tile) }]).map(({ from, count, M }) => ({ side, part: 0, first: 3 * from, count: 3 * count, start: starts.get(key), own: mul(home, M) }));
  });
  places.set(inHexagons(cut, model));
  return { tri: cut.tri, places, parts: all.filter((x) => x.side < 0), cuffs: all.filter((x) => x.side >= 0) };
}
