// The pairs of pants as Quotient paints them, each in a hue of its own. Flags go from the
// middle of a sheet to its corners and to the middles of its sides.
import { apply, compose, mul, range, transpose } from '../../math.js';
import { column, mirrored, rays } from '../tiles.js';
import { H, dual, inverse } from './plane.js';

// Color the graph of the pieces greedily, preferring the least-used colors.
function color(pieces) {
  const uses = (hue) => pieces.filter((p) => p.hue === hue).length;
  for (const piece of pieces) {
    const taken = piece.ends.map((e) => e.mate?.piece.hue);
    const free = range(6).filter((h) => !taken.includes(h));
    piece.hue = free.sort((a, b) => uses(a) - uses(b))[0];
  }
}

export function tilesOf(pieces, base) {
  const [{ ends, flat }] = pieces;
  // One piece with three points is a triangle, and one that two half-turns squeeze onto the
  // waist of a funnel has no area.
  if (pieces.length === 1) {
    const corners = ends.map((e) => apply(base.map, e.tip ?? e.vertices[0]));
    if (flat) return column(H, H.frame(corners[0], corners[1]), H.dist(corners[0], corners[1]));
    const orders = ends.map((e) => e.order);
    if (!ends.some((e) => e.cut)) return mirrored(H, corners, orders);
  }
  color(pieces);
  // Across a twisted cut the back of a piece has other neighbors than its front.
  const hands = pieces.some((p) => p.ends.some((e) => e.cut?.twist)) ? [1, -1] : [1];
  const order = [base.piece, ...pieces.filter((p) => p !== base.piece)];
  const numberOf = ({ piece, hand }) => order.indexOf(piece) + (hand === hands[1] ? order.length : 0);
  const pose = (piece) => H.lift(piece.center);
  function tile(piece, hand) {
    const cuffs = piece.ends.filter((e) => e.cut).map((e) => e.outside);
    const sides = [...piece.seams, ...cuffs].map((side) => {
      const line = apply(transpose(pose(piece)), dual(side));
      // Over a twisted cuff there are two of them, and the first keeps the hand.
      const step = piece[hand].find(({ over }) => over === side);
      if (!step) return { line };
      const motion = compose(inverse(pose(step.piece)), inverse(step.map), pose(piece));
      return { line, to: numberOf(step), motion };
    });
    // A cusp is one corner, and its sides are measured up to a horocycle.
    const corners = piece.ends.flatMap(({ cut, tip, vertices: [p, q = p] }) =>
      cut ? [p, q].map((at) => ({ at, first: at, last: at })) : [{ at: tip ?? p, first: p, last: q }],
    );
    const middles = corners.map(({ last }, i) => H.mix(last, corners[(i + 1) % corners.length].first, 0.5));
    const places = corners.map((c) => c.at);
    const flags = piece.flat ? [] : rays(inverse(pose(piece)), middles, places);
    return { hue: piece.hue, sides, rays: flags };
  }
  return {
    entry: inverse(mul(base.map, pose(base.piece))),
    list: hands.flatMap((hand) => order.map((piece) => tile(piece, hand))),
  };
}
