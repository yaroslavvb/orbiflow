// body-signs.js — the signs of the cone points on a cushion: 3333 and 22222 for as long as the scissors have not cut them, and 237 and its like, a pair of pants with three points and nothing between them, which no hand can cut.
//
// Every closed shape has the signs of its points beside them. A cushion that is cut has them from the figure that the scissors cut (body-figure.js). Until Thu 24 Dec 2026 237 stood there without a sign, on the page and as it opened.
//
//   cushionSigns(model)   -> what page-body.js asks of such a figure for its names { id, stance, size, step, cuts, marks(eye), hides(), rims(), hit(), loopAbout(), choose() }, or null where the surface is no cushion
//
// Pure: no DOM, no WebGL.

import { add3, cross3, dot3, len3, norm3, scale3, sub3 } from './gl-math.js';
import { apply, inv, mul } from './hyp.js';
import { coarse } from './body-draw.js';
import { drawsHypPillow, hypPillowDomain } from './hyp-pillow-domain.js';
import { printedUnfold } from './printed-unfold.js';

/** So far off its point a sign stands, and so wide are the boxes of the mesh that hides it, in radii of the figure: as on a figure that is cut. */
const OFF = 0.085, BOX = 0.055;

export function cushionSigns(model) {
  const domain = drawsHypPillow(model) ? hypPillowDomain(model) : null;
  if (!domain) return null;
  const { mesh, stand } = printedUnfold(model), { pos, tri, places } = mesh.at(1), n = pos.length / 3, { st, geo } = model, home = inv(st.view), marks = [], at3 = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  /**
   * The way out from the point k, to where its sign stands. On a cushion that can be cut it is that of the figure which is, so that no sign moves as the scissors come: as the closed mesh is lit there (body-cut.js, outOf). On one that no
   * hand can cut, away from the middle.
   */
  const outAt = (k) => {
    const x = at3(k);
    if (!Object.keys(st.cuts ?? {}).length) return norm3(x);
    let lit = [0, 0, 0];
    for (let j = 0; j < tri.length; j += 3) if (tri[j] === k || tri[j + 1] === k || tri[j + 2] === k) { const a = at3(tri[j]); lit = add3(lit, cross3(sub3(at3(tri[j + 1]), a), sub3(at3(tri[j + 2]), a))); }
    return scale3(lit, Math.sign(dot3(lit, x)) / len3(lit));
  };
  geo.hex.forEach((H, y) => H.end.forEach((E, i) => {
    const { f } = st.pants[y][i];
    if (E.kind !== 'cone' || f === undefined || marks.some((q) => q.f === f)) return;
    // (the mesh has a corner at each of them: the point of it whose place is nearest)
    const [a, b, c] = apply(mul(domain.view, mul(home, geo.M[y])), E.P);
    let best = 0, least = Infinity;
    for (let k = 0; k < n; k++) { const d = c * places[3 * k + 2] - a * places[3 * k] - b * places[3 * k + 1]; if (d < least) { least = d; best = k; } }
    const x = at3(best);
    marks.push({ key: 'f' + f, f, x, at: add3(x, scale3(outAt(best), OFF)) });
  }));
  let shade = null;
  function hides() {
    if (!shade) { const few = coarse({ X: pos, n, tri, piece: new Uint8Array(n) }, BOX); shade = { pos: Float32Array.from({ length: 3 * few.of.length }, (_, j) => pos[3 * few.of[(j - (j % 3)) / 3] + (j % 3)]), n: few.of.length, tri: few.tri, m: few.tri.length / 3 }; }
    return shade;
  }
  return { id: 'hyp-pillow', stance: { id: 'hyp-pillow', stand }, size: 1, step: 0, cuts: [], marks: () => marks, hides, rims: () => [], hit: () => null, loopAbout: () => null, choose() {} };
}
