// checkerboard.js — the print Checkerboard (`checker`; its line in the list has room for Checker, three to a row on a phone): every copy of the surface's tile whole, light, and its mirror images dark.
//
// His typed word of Fri 1 Jan 2027, "Yes, add the checkerboard layer", after a question on Figure 9 of "The Smooth Power of
// the 'Neandertal Method'" (Montag, Reinhardt and Richter-Gebert, arXiv 2507.07569): five discs of ∗4232, black and white,
// each at another Length. The Quotient cuts a tile into smaller pieces, and the tile's own shape is lost among them; here
// nothing is drawn but the tile, so that one sees what a slider does to it.
//
// WHERE: a surface whose tile has mirrors for all its sides (isChecked): a mirror's polygon (∗4232, ∗642, ∗23∞, ∗632, ∗532), two
// mirrors (∗∗), one (∗). There two tiles that share a side are always each other's image, so no two of one colour
// touch along one. With a cone point, a handle or a crosscap a tile has sides that are no mirrors: where those run is a choice
// and no fact of the surface, and the list leaves the print out. Left out too: a rosette, whose tile has no end to draw it to;
// a surface whose mirrors run out into a funnel, and a ring between two mirrors of the hyperbolic plane (∗∞∗∞); and ∗∞∞, whose two mirrors
// are one feature to this page (euclid-model.js), so that a print cannot tell its light strips from its dark ones.
//
//   isChecked(model)       has it the print?
//   checkerboardOf(model)  its strands: by tile on the hyperbolic plane, by feature on a flat or a round surface (kaleido.js)

import { I3, apply } from './hyp.js';
import { clipConvex, cuspsOf, entryOf, fillStrand, hypLineStrand, segsOf, shapeKey, wholeOf } from './hyp-pieces.js';
import { hasWholeTile, wholeTilesOf } from './kaleido.js';
import { CHECKER_INKS } from './quotient-palette.js';

export function isChecked(model) {
  if (!model || !model.st) return false;
  return model.kind === 'H' ? model.st.mirrorDouble === 'poly' : hasWholeTile(model);
}

// The hexagons of one tile meet along the cuts, in one colour. Each is softened at its rim, so a hair of the ground would
// show there: a line of their own colour lies over it, in the other one in a mirror image. (Not along the one between two
// corners of order 2 and the rest of the tile: that pair of pants is squeezed onto a line, and beyond it is the mirror image.)
const JOIN = { look: 'plain', rib: 0.012, wmax: 1.6 };
function joint(a, b) {
  const s = hypLineStrand(a, b, { ...JOIN, color: CHECKER_INKS[0], segs: segsOf(a, b) });
  return s && Object.assign(s, { flipColor: CHECKER_INKS[1] });
}

function tilesH(model) {
  const { st, geo } = model, key = shapeKey(st);
  if (model._checker?.key === key) return model._checker.out;
  const out = geo.hex.map((H, y) => {
    const Ci = geo.Ci[y] || I3, whole = clipConvex(wholeOf(H).map((v) => apply(Ci, v)), []);
    const isSeam = ({ cuff }) => cuff !== undefined && geo.sides[st.pants[y][cuff].c].every((s) => s && !geo.hex[s.y].flat);
    const joints = H.sides.filter(isSeam).map(({ from }) => joint(...[from, (from + 1) % H.verts.length].map((k) => apply(Ci, H.verts[k]))));
    return entryOf([fillStrand(whole, ...CHECKER_INKS), ...joints].filter(Boolean), cuspsOf(H, Ci));
  });
  out.byTile = true;
  model._checker = { key, out };
  return out;
}

export function checkerboardOf(model) {
  if (!isChecked(model)) return [];
  return model.kind === 'H' ? (model.geo ? tilesH(model) : []) : wholeTilesOf(model, CHECKER_INKS) || [];
}
