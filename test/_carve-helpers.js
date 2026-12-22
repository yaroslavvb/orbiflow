// _carve-helpers.js — what the tests of the Cut share (carve.test.js, carve-extreme.test.js): every copy of every cone
// point near the centre, whether two such sets are the same pattern, and a pick at random from a list.
import { apply, dist } from '../src/hyp.js';
import { geometry } from '../src/tree.js';
import { tilesWithin } from '../src/tile-walk.js';

/** Every copy of every cone point within the distance R of the centre: [[points of feature 0], ...]. */
export function copies(st, R) {
  const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(R + 1.5), { max: 200000 }), out = st.orders.map(() => []);
  for (const t of tiles) for (let i = 0; i < 3; i++) {
    const e = st.pants[t.y][i];
    if (e.f === undefined) continue;
    const p = apply(t.M, geo.hex[t.y].end[i].P);
    if (p[2] > Math.cosh(R)) continue;
    if (!out[e.f].some((q) => dist(p, q) < 1e-6)) out[e.f].push(p);
  }
  return out;
}
/** Is every copy in A (those within the distance Rin of the centre) a copy in B too, and the other way round? (B and A are collected a little further out than Rin, so that a copy at the rim is not missed.) */
export function samePattern(A, B, tol = 1e-6, Rin = Infinity) {
  const zin = Math.cosh(Rin);
  for (const [X, Y, name] of [[A, B, 'before'], [B, A, 'after']]) for (let f = 0; f < X.length; f++) for (const p of X[f]) {
    if (p[2] > zin) continue;
    let best = Infinity;
    for (const q of Y[f]) best = Math.min(best, dist(p, q));
    if (best > tol) return `feature ${f}: a copy ${name} has none within ${tol} (nearest ${best.toExponential(2)})`;
  }
  return null;
}
export const pick = (R, list) => list[Math.floor(R() * list.length)];
