// The tiles that Quotient paints. A tile is a convex piece of the plane with a hue, seen
// from its middle. It has
//   sides   each a line, positive outside, with the number of the tile beyond it and the
//           motion of a point from here to there, or neither beyond the waist of a funnel.
//           The first three part a tile from a mirror image of its own, the others are cuts
//   rays    from the middle to corners and to the middles of sides, each with the tone that
//           follows it counterclockwise, 1 for light and −1 for deep
// And the entry is the motion from the cell to the first tile.
import { apply, cross, range, unit } from '../math.js';

export const rays = (local, light, deep) =>
  [light, deep].flatMap((points, i) => points.map((p) => [...unit(apply(local, p).slice(0, 2)), i ? -1 : 1]));
const reflecting = (G, line, to = 0) => ({ line, to, motion: G.reflect(line) });

// A tile that goes on without an end, on one side of a line and between two lines across it.
export function column(G, frame, width) {
  const [sine, , cosine] = G.polar(width, 0);
  const end = [cosine, 0, -sine];
  const sides = [[0, -1, 0], [-1, 0, 0], end].map((line) => reflecting(G, line));
  return { entry: G.inverse(frame), list: [{ hue: 0, sides, rays: [] }] };
}

// A triangle between the mirrors of a group that holds the group of the surface. The line
// between two corners of one order is a mirror of a bigger one still. A square is for a
// plane of squares with their diagonals, where a cut goes along the last side.
export function mirrored(G, corners, orders = []) {
  const { length } = corners;
  const at = (i) => corners[i % length];
  const local = G.inverse(G.lift(G.middle(corners)));
  const lines = corners.map((p, i) => {
    const line = cross(apply(local, p), apply(local, at(i + 1)));
    return unit(line, -Math.sign(line[2]) * Math.sqrt(G.form(line, line)));
  });
  const between = orders.flatMap((_, i) => (orders[(i + 1) % 3] === orders[(i + 2) % 3] ? [i] : []));
  const flags =
    length > 3
      ? [[corners[1]], [corners[3]]]
      : [between.map(at), between.map((i) => G.mix(at(i + 1), at(i + 2), 0.5))];
  if (!G.curvature && orders[0] === 4) flags.reverse(); // on 442 and *442, as in the full app
  const tile = (hue) => ({
    hue,
    sides: lines.map((line, i) => reflecting(G, line, i < 3 ? hue : 1 - hue)),
    rays: rays(local, ...flags),
  });
  return { entry: local, list: range(length - 2).map(tile) };
}
