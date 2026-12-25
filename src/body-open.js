// body-open.js — the closed shape of a surface that he has cut or slid (body-figure.js), as Unfold opens it (open-unfold.js). Pure: no DOM, no WebGL.
//
// Unfold cuts the sheet of a figure into petals by two things that each of its points knows: where it lies in the cell that the sheet is made of, and where in the pattern (open-sheet.js). A cut
// changes neither the shape nor its sheet, and a slide moves the pattern on it and nothing else. So a surface that he has cut or slid opens by the sheet it had where he found it: that sheet's own
// points and triangles, with the places that they have in the pattern now (body-map.js, foundFor). It falls into the petals it had there, whatever he has cut it by.
//
// (The body's own mesh is none to open. It is cut along the lines of the pattern, and they run beside the sheet's own creases by a hair here and there: splinters, by which the front fell into a
// hundred parts, or was no disc at all. xxx and oxx opened so as one crumpled leaf with the scissors on, and so did every third surface after one cut or another)
//
//   openedAs(body, model, shape, home)   in steps (in-steps.js) -> `shape` (printed-unfold.js) with that mesh: { pos, norm, tri, places, cellAt, piece, fade }. home: the surface as it opens

import { foundFor } from './body-map.js';
import { unitPt } from './hyp.js';
import { printedUnfold } from './printed-unfold.js';

export function* openedAs(body, model, shape, home) {
  const { cellAt, piece, fade } = printedUnfold(home).mesh.at(1), { n, X, N, tri, places, ends } = yield* foundFor(body, model);
  // (a new point is the middle of a side, and so it is in the cell, whose lines are straight where the sheet has its creases)
  const grown = (A, w, middle) => {
    if (!A || !ends.length) return A || null;
    const out = new Float64Array(w * n);
    out.set(A);
    for (let i = A.length, k = 0; i < w * n; i += w, k += 2) middle(out, i, w * ends[k], w * ends[k + 1]);
    return out;
  };
  const mesh = {
    pos: X, norm: N, tri, places,
    cellAt: grown(cellAt, 3, (A, i, a, b) => A.set(unitPt([A[a] + A[b], A[a + 1] + A[b + 1], A[a + 2] + A[b + 2]]), i)),
    piece: grown(piece, 1, (A, i, a) => { A[i] = A[a]; }),
    fade: grown(fade, 1, (A, i, a, b) => { A[i] = (A[a] + A[b]) / 2; }),
  };
  return { ...shape, mesh: { at: () => mesh } };
}
