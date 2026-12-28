// The groups of a triangle and the features of a surface, for the tables of sphere.js and flat.js.
import { mirrored } from './tiles.js';

// A feature is seen from a frame at its point.
export const featureIn = (G) => (kind, point, order) => ({ kind, order, frame: G.lift(point) });

// The mirrors in the sides of a triangle, or the rotations about its corners.
export function triangular(G, corners, orders, mirrors) {
  const feature = featureIn(G);
  return {
    steps: corners.map((p, i) => (mirrors ? G.mirror(p, corners[(i + 1) % 3]) : G.turn(p, orders[i]))),
    features: corners.map((p, i) => feature(mirrors ? 'corner' : 'cone', p, orders[i])),
    tiles: mirrored(G, corners, orders),
  };
}
