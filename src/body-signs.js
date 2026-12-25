// body-signs.js — the signs of the cone points on a cushion that no hand can cut: 237 and its like, a pair of pants with three points and nothing between them.
//
// Every closed shape has the signs of its points beside them. The other cushions, 3333 and 22222, have theirs from the figure that the scissors cut (body-figure.js), which is made ahead for them. There is
// none for this one, and until Thu 24 Dec 2026 it stood there without a sign, on the page and as it opened.
//
//   cushionSigns(model)   -> what page-body.js asks of such a figure for its names { id, stance, size, step, cuts, marks(eye), hides(), rims(), hit(), loopAbout(), choose() }, or null where the surface is no cushion
//
// Pure: no DOM, no WebGL.

import { apply, inv, mul } from './hyp.js';
import { coarse } from './body-draw.js';
import { createHypPillowMesh, drawsHypPillow, hypPillowDomain } from './hyp-pillow-domain.js';
import { printedUnfold } from './printed-unfold.js';

/** So far off its point a sign stands, and so wide are the boxes of the mesh that hides it, in radii of the figure: as on a figure that is cut. */
const OFF = 0.085, BOX = 0.055;

export function cushionSigns(model) {
  const domain = drawsHypPillow(model) ? hypPillowDomain(model) : null;
  if (!domain) return null;
  const { X: places, n } = domain.base.mesh, { pos, tri } = createHypPillowMesh(domain).at(1), { st, geo } = model, home = inv(st.view), marks = [];
  geo.hex.forEach((H, y) => H.end.forEach((E, i) => {
    const { f } = st.pants[y][i];
    if (E.kind !== 'cone' || f === undefined || marks.some((q) => q.f === f)) return;
    // (the mesh has a corner at each of them: the point of it whose place is nearest)
    const [a, b, c] = apply(mul(domain.view, mul(home, geo.M[y])), E.P);
    let best = 0, least = Infinity;
    for (let k = 0; k < n; k++) { const d = c * places[3 * k + 2] - a * places[3 * k] - b * places[3 * k + 1]; if (d < least) { least = d; best = k; } }
    const x = [0, 1, 2].map((q) => pos[3 * best + q]), off = 1 + OFF / Math.hypot(...x);
    marks.push({ key: 'f' + f, f, x, at: x.map((v) => v * off) });
  }));
  let shade = null;
  function hides() {
    if (!shade) { const few = coarse({ X: pos, n, tri, piece: new Uint8Array(n) }, BOX); shade = { pos: Float32Array.from({ length: 3 * few.of.length }, (_, j) => pos[3 * few.of[(j - (j % 3)) / 3] + (j % 3)]), n: few.of.length, tri: few.tri, m: few.tri.length / 3 }; }
    return shade;
  }
  return { id: 'hyp-pillow', stance: { id: 'hyp-pillow', stand: printedUnfold(model).stand }, size: 1, step: 0, cuts: [], marks: () => marks, hides, rims: () => [], hit: () => null, loopAbout: () => null, choose() {} };
}
