// The pairs of pants as Quotient paints them, each in a hue of its own. Flags go from the
// middle of a sheet to its corners and to the middles of its sides.
import { apply, compose, mul, transpose } from '../../math.js';
import { mirrored, rays, reflecting } from '../tiles.js';
import { H, inverse } from './plane.js';

// Color the graph of the pieces greedily, preferring the least-used colors.
function coloring(pieces) {
  const hues = [];
  const uses = (hue) => hues.filter((h) => h === hue).length;
  for (const { ends } of pieces) {
    const taken = ends.map((e) => hues[e.bridge?.piece.id]);
    const free = [0, 1, 2, 3, 4, 5].filter((h) => !taken.includes(h));
    hues.push(free.sort((a, b) => uses(a) - uses(b))[0]);
  }
  return hues;
}

// Half the strip across a waist, from one mirror to the next. It has no end.
export function strip(frame, width) {
  const lines = [
    [0, -1, 0],
    [-1, 0, 0],
    [Math.cosh(width), 0, -Math.sinh(width)],
  ];
  return { entry: inverse(frame), list: [{ hue: 0, sides: lines.map((l) => reflecting(H, l)), rays: [] }] };
}

export function tilesOf(pieces, base) {
  const [{ ends, flat }] = pieces;
  // One piece with three points is a triangle, and one that two half-turns squeeze onto the
  // waist of a funnel has no area.
  if (pieces.length === 1) {
    const corners = ends.map((e) => apply(base.map, e.tip ?? e.vertices[0]));
    if (flat) return strip(H.frame(corners[0], corners[1]), H.dist(corners[0], corners[1]));
    if (!ends.some((e) => e.cut))
      return mirrored(
        H,
        corners,
        ends.map((e) => e.order),
      );
  }
  const hues = coloring(pieces);
  // Across a twisted cut the back of a piece has other neighbors than its front.
  const hands = pieces.some((p) => p.ends.some((e) => e.cut?.twist)) ? [1, -1] : [1];
  const order = [base.piece, ...pieces.filter((p) => p !== base.piece)];
  const numberOf = ({ piece, hand }) => order.indexOf(piece) + (hand === hands[1] ? order.length : 0);
  const pose = (piece) => H.lift(piece.center);
  function tile(piece, hand) {
    const sides = piece.sides.map((side) => {
      const line = apply(transpose(pose(piece)), H.dual(side));
      const steps = piece[hand].filter(({ over }) => over === side);
      const step = steps.find((s) => s.hand === hand) ?? steps[0];
      if (!step) return { line };
      const motion = compose(inverse(pose(step.piece)), inverse(step.map), pose(piece));
      return { line, to: numberOf(step), motion };
    });
    // A cusp is one corner, and its sides are measured up to a horocycle.
    const corners = piece.ends.flatMap(({ cut, tip, vertices: [p, q = p] }) =>
      cut ? [p, q].map((at) => ({ at, first: at, last: at })) : [{ at: tip ?? p, first: p, last: q }],
    );
    const middles = corners.map(({ last }, i) => H.mix(last, corners[(i + 1) % corners.length].first, 0.5));
    const flags = piece.flat
      ? []
      : rays(
          inverse(pose(piece)),
          middles,
          corners.map((c) => c.at),
        );
    return { hue: hues[piece.id], sides, rays: flags };
  }
  return {
    entry: inverse(mul(base.map, pose(base.piece))),
    list: hands.flatMap((hand) => order.map((piece) => tile(piece, hand))),
  };
}
