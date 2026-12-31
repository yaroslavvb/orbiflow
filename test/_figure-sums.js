// _figure-sums.js — the figure of a surface that wears its print (src/printed-unfold.js), in a line of numbers: how many triangles it has, how much of the
// pattern lies on it, how large it is, how its light goes with its faces, and where on it which part of the pattern lies. Sums over the whole sheet, and not
// its points: along which of two equal diagonals a sheet is cut, or which of two like ends comes first, the last digit of a sine decides, and that is another
// one on another chip.
//
// test/fixtures/figure-sums.json has the lines of the code as it was before the figures were made faster (66cb0e6b, Wed 23 Dec 2026); and those of 632, 442, 333
// and 2222 as they are since Thu 24 Dec 2026, when these four became painted figures: the same balls, point for point, turned and as large as the page has the others.
// The light of ×, 2×, 3×, ∗×, 22× and ××× is that of src/seam-light.js, of the same day; and the side of the pattern that 18 figures with a mirror or a cross-cap face the eye with is that of
// src/skin-hand.js: the word alone, for the sums are the same. The line of ∗∗×× is of Sun 27 Dec 2026, when it came into the catalogue. Those of 22∗∞, o∗∞ and
// 333∗∞ are of Tue 29 Dec 2026, when their prints lost the teeth by the mouth (src/skin-mouth.js). Those of 2∗2, 2∗3 and 3∗2 are of Wed 30 Dec 2026, when their sheets came to end where the mirror runs
// (src/unfold-figure-ways.js, hatOnGlobe).
// A change that is meant to change a figure writes them anew: node test/_figure-sums.js > test/fixtures/figure-sums.json
import { fileURLToPath } from 'node:url';
import { CATALOGUE, cross, dot, len, sub } from './_unfold-start-helpers.js';
import { makeModel, parseSignature } from '../src/model.js';
import { printedShape } from '../src/printed-shapes.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { BY_LINK } from '../tools/jets-list.mjs';

/** Every surface of the catalogue, but for iiii (its four ends are alike to a last digit), and what a link alone opens; and of the kinds that it has none of: cone points beside handles, funnels, cross-caps with cone points, and what else was typed. */
export const SURFACES = [...new Set([...CATALOGUE.filter((sig) => sig !== 'iiii'), ...BY_LINK, 'o2', 'o2223', 'o*333', 'oo2', 'oi2', 'o2222', 'ooooo', '2222f', '22f*', 'fff', '22222', '3333', '4444', '222222', '223*', '*2*2', '2*44', '*4444', '***', '4*', '55', '*55', '3xx'])];

/** How much of the pattern a triangle holds whose corners i lie at uv in its flat picture: exact on the hyperbolic plane (k: -1) and on the ball (1), however the sheet is cut. */
function patternIn(uv, i, k) {
  const [p, q, r] = i.map((v) => { const x = uv[2 * v], y = uv[2 * v + 1], d = 1 + k * (x * x + y * y); return [(2 * x) / d, (2 * y) / d, (2 - d) / d]; });
  const det = dot(p, cross(q, r)), by = (a, b) => k * (a[0] * b[0] + a[1] * b[1]) + a[2] * b[2];
  return Math.abs(k ? 2 * Math.atan2(det, 1 + by(p, q) + by(q, r) + by(r, p)) : det / 8);
}
const lengthOf = (lines) => (lines || []).reduce((sum, { points }) => points.reduce((s, p, i) => s + (i ? len(sub(p, points[i - 1])) : 0), sum), 0);

/** [drawing, which way its print faces, triangles, sums...], or [''] where the surface has no printed drawing. */
export function figureSums(sig) {
  const m = makeModel(parseSignature(sig)), id = printedShape(m), s = id && id !== 'torus' ? printedUnfold(m, { inverse: [0.5, 0.11, -0.07, -0.5] }) : null;
  if (!s) return [id];
  const painted = id.startsWith('painted'), opens = id === 'cylinder', k = { H: -1, E: 0, S: 1 }[m.kind], out = [id, s.front || '', s.mesh.at(1).tri.length / 3];
  // (shut; and `**`, whose sheet opens by a way of its own, at two more places of it: half open, flat. How the others open is another sheet's work: test/open-way.test.js)
  for (const t of opens ? [1, 0.45, 0] : [1]) {
    const { pos, norm, uv, tri, tile, fade } = s.mesh.at(t), at = (v) => pos.subarray(3 * v, 3 * v + 3);
    // (a point's place in the one tile that is printed, or in the flat picture; on the ball it is drawn in, for the picture of the far pole lies at infinity)
    const flat = (v) => { const from = tile || uv, x = from[2 * v], y = from[2 * v + 1], d = k > 0 ? 1 + x * x + y * y : 1; return [1, x / d, y / d]; };
    const where = new Array(9).fill(0);
    let pattern = 0, area = 0, light = 0, own = 0, faded = 0;
    for (let j = 0; j < tri.length; j += 3) {
      const i = [tri[j], tri[j + 1], tri[j + 2]], [a, b, c] = i.map(at), [f, g, h] = i.map(flat), face = cross(sub(b, a), sub(c, a)), A = len(face) / 2, P = patternIn(uv, i, k);
      pattern += P; area += A;
      for (let n = 0; n < 9; n++) { const x = n % 3, y = (n - x) / 3; where[n] += (A * (a[x] + b[x] + c[x]) * (f[y] + g[y] + h[y])) / 9; }
      for (const v of i) { light += dot(face, norm.subarray(3 * v, 3 * v + 3)) / 6; if (fade) faded += (A * fade[v]) / 3; }
      if (tile) own += patternIn(tile, i, k);
    }
    out.push(pattern, area, light / area, ...where.map((v) => v / area));
    if (painted) out.push(own, faded / area, lengthOf(s.rails), lengthOf(s.seams));
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // (all, to four places; or those that are asked for, to the last digit)
  const some = process.argv.slice(2), places = (v) => (typeof v === 'number' && !some.length ? +v.toFixed(4) : v);
  console.log(`{\n${(some.length ? some : SURFACES).map((sig) => `  ${JSON.stringify(sig)}: ${JSON.stringify(figureSums(sig).map(places))}`).join(',\n')}\n}`);
}
