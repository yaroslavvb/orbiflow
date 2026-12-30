// fluid-domain-slide.js — the piece of a hyperbolic surface that a slider has reshaped, laid over the piece of the shape that its ink is still on: which place of the one lies where on the other (slide-map.js), tile by tile, over all that
// the pictures of the new one show.

import { I3, ORIGIN, apply, inv, mul } from './hyp.js';
import { slideMap, tubeMap } from './slide-map.js';
import { standsAt } from './fluid-domain-frame.js';
import { locate } from './tile-locate.js';

const isTube = (d) => d.len !== undefined;
/** Are the two pieces one surface in two shapes, with a slider's way from the one to the other? (A Cut and a Join make pairs of pants of their own, tree.js.) */
export const isSlid = (a, b) => !!(a && b && a.kind === 'H' && b.kind === 'H' && (isTube(a) ? isTube(b) && a.len !== b.len && a.key.split('|')[1] === b.key.split('|')[1]
  : a.shape && b.shape && a.shape.st.pants === b.shape.st.pants && a.shape._cutsVer !== b.shape._cutsVer));

/** The place in the middle of the pane, which a slider leaves where it is (slider-hold.js), in the tile that it lies in: { y, p }, in the frame at that one's middle. null: it lies in none. */
export function middleOf({ st, geo }) {
  if (st.elementary) return null;
  const at = st._held?.at ?? ORIGIN, t = locate(geo, at);
  return t && { y: t.y, p: apply(geo.Ci[t.y], apply(inv(t.M), at)) };
}

/** Whether a tile comes near the piece `d`, or, `all`, near anything that its pictures show: (y, A), the hexagon y with its middle at A. */
function nearTo({ walls, domCenter: c, domHalf: h, shape }, all) {
  const far = 2 * Math.atanh(Math.min(0.98, Math.hypot(Math.abs(c[0]) + h[0], Math.abs(c[1]) + h[1]))), { hc } = shape;
  const most = hc.map(({ radius }) => Math.cosh(far + radius)), past = hc.map(({ radius }) => Math.sinh(radius + 0.02)), lines = all ? [] : walls.map(({ w }) => [w[0], w[1], w[2] - 1, 1 / Math.sqrt(2 * (w[2] - 1))]);
  return (y, A) => A[8] <= most[y] && lines.every(([a, b, z, k]) => (A[2] * a + A[5] * b - A[8] * z) * k <= past[y]);
}

/**
 * How the piece `b` comes by what the piece `a` has, which was of the same surface in another shape: { from: a, map: slideMap, tiles: for each of `ways` (tc-inks.js, waysBetween) those over the piece b, { y, par, A, B }, how one stands in b's frame and its like
 * in a's }. pa, pb: where the picture lies on either (picToDomMatrix). `mid`: middleOf; `all`: tiles over all that b's pictures show, and not over the piece alone.
 */
export function slideBetween(model, a, pa, b, pb, ways, { mid = null, all = false } = {}) {
  const tube = isTube(b), y = tube ? 0 : b.domPants, map = tube ? tubeMap(b.len, a.len) : slideMap(b.shape, a.shape, mid);
  const at = (d, p) => { const M = mul(p.M, standsAt(model, d)); return tube ? M : mul(M, d.shape.C[y]); }, A = mul(mul(pa.M, inv(pb.M)), at(b, pb)), B = at(a, pa), isNear = tube ? null : nearTo(b, all);
  return { from: a, map, tiles: ways.map(({ M }) => map.tiles({ y, par: 0, A: mul(inv(M || I3), A), B }, isNear)) };
}
