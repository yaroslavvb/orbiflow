// canvas-bands.js — how wide the 2D canvas lays the bands and the lines of a picture of the hyperbolic plane that it has for a while only.
//
// The canvas has the first pictures of a visit and of a press, until the card has its painter. Those that stay are the folding painter's, wherever that one has the print (plan-pattern.js, planPainter): one piece of the surface, painted once in the disc
// about its own middle, and laid on every copy. So a band is as wide there as the piece has it, by the plane's own measure: the thinner the farther out its copy lies, and on Klein's chart, whose middle is twice as large as the disc's, twice as wide there.
// The canvas held every stretch of a band to its 11 px at its own place, as the strands' painter does. Until Thu 31 Dec 2026 the Voronoi of 433 on Klein's disc came up with bands of 11 px, and they doubled in one picture a second later.
//
//   foldsAs(view, piece)   { crisp, coarse }: how that painter will find the view, for the plan
//   foldedBands(p)   the law for a picture that the folding painter is to have, or null where the canvas's own is that one's too:
//     wideAt(pts, T, w0, most, least)   for each point of a strand (told where its copy T has it) how wide its band is there, by the plane's own measure: w0, but no more and no fewer px than `most` and `least` in the piece's picture
//     pxOf(pts)   and how many px that is in the piece's picture, on the whole: its dark edge goes by it (paint-2d.js, sideOf)
//     lineAt(n, far, px)   the same of a funnel's lines, which have so many `px` in the piece's picture: of the one that runs `far` beyond the waist whose normal is n
//     gone     how far the widths have gone over to the canvas's own law, 0 to 1

import { apply, footOf, mcross, mul } from './hyp.js';
import { flag } from './flags.js';
import { foldPoint, picToDomMatrix } from './fluid-domain.js';
import { computeHypBakeZoom, freshModel, pieceOf, resolveHypTargetRpx } from './domain-bake.js';
import { bandLaw, fieldBandsOf, fieldLinesOf, isSharpIn, isTooLarge, straightId } from './domain-cell.js';
import { KLEIN_ID, UHP_ID } from './chart-ids.js';

const kept = new WeakMap(), atlasSize = () => flag('domain.gl.bakeSize');

export const foldsAs = ({ G, Rpx, zoom, dpr }, piece) => ({ crisp: isSharpIn(G, dpr, atlasSize(), piece), coarse: isTooLarge(piece, atlasSize(), (Rpx / zoom) * dpr) });

/**
 * How far the widths of the folding painter's picture have gone over to the strands' painter's, 0 to 1: by and by, as a zoom comes to where that one takes over, where the shader lays them from a field (domain-cell.js, bandLaw), and else not at all. (On the
 * disc and on Klein's chart it has the field only where no mark is shown: domain-gl.js, mayField. With the marks its picture of the piece has the bands at every zoom, and they grow with that.)
 */
function goneOver({ o, G, Rpx, zoom, dpr }, piece, atlasRpx) {
  const isStraight = straightId(G.chartId), hasField = flag('domain.gl.bands') && !piece.colorSym && (isStraight || o.marks === false) && !(piece.hasFunnel && (isStraight || G.chartId === KLEIN_ID)) && !!(fieldBandsOf({ ...o, cones: null }, !isStraight) || fieldLinesOf(o));
  return (hasField && bandLaw({ chartId: G.chartId, Rpx, zoom, dpr, bakeSize: atlasSize(), bakeZoom: computeHypBakeZoom(piece), atlasRpx, domain: piece })?.[0]) || 0;
}

export function foldedBands(p) {
  const { o, G, Rpx, zoom } = p, model = o.model && freshModel(o.model), piece = model && (o.domain || pieceOf(model));
  if (!piece || piece.kind !== 'H' || G.deep || G.chartId === UHP_ID) return null;
  const atlasRpx = resolveHypTargetRpx({ Rpx, zoom, model }, piece), gone = goneOver(p, piece, atlasRpx);
  if (gone >= 1) return null;
  const { M } = picToDomMatrix(model, piece);
  return {
    gone,
    wideAt(pts, T, w0, most, least) {
      let got = kept.get(pts);
      // (all copies of a strand lie alike in the piece: it is asked of one)
      if (!got || got.piece !== piece || got.atlasRpx !== atlasRpx || got.w0 !== w0) {
        let sum = 0;
        const at = mul(M, T), wide = Float64Array.from(pts, (q) => { const px = atlasRpx / (1 + foldPoint(piece, apply(at, q)).q[2]), w = Math.max(least, Math.min(most, w0 * px)); sum += w; return w / px; });
        kept.set(pts, (got = { piece, atlasRpx, w0, wide, px: sum / pts.length }));
      }
      return got.wide;
    },
    pxOf: (pts) => kept.get(pts).px,
    // (by the mean of a few of its places: along the one turn of it that the piece has it is some tenths wider at the ends than in the middle)
    lineAt(n, far, px) {
      const foot = footOf(n), way = mcross(n, foot), ch = Math.cosh(far), sh = Math.sinh(far); let sum = 0;
      for (let i = -3; i <= 3; i++) { const a = Math.cosh(i / 3) * ch, b = Math.sinh(i / 3) * ch; sum += 1 + foldPoint(piece, apply(M, foot.map((v, c) => v * a + way[c] * b - n[c] * sh))).q[2]; }
      return (px * sum) / (7 * atlasRpx);
    },
  };
}
