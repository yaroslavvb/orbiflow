// The groups of a triangle and the features of a surface, for the tables of sphere.js and wallpaper.js.
import { mirrored } from './tiles.js';

// A feature is seen from a frame at its point.
export const featureIn = (G) => (kind, point, order) => ({ kind, order, frame: G.lift(point) });

// The mirrors in the sides of a triangle, or the rotations about its corners.
export function triangular(G, corners, orders, mirrors) {
  const [a, b, c] = corners;
  const feature = featureIn(G);
  return {
    steps: mirrors
      ? [G.mirror(a, b), G.mirror(a, c), G.mirror(b, c)]
      : corners.map((p, i) => G.turn(p, orders[i])),
    features: corners.map((p, i) => feature(mirrors ? 'corner' : 'cone', p, orders[i])),
    tiles: mirrored(G, corners, orders),
  };
}
