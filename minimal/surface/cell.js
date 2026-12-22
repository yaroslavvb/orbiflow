// The cell is every point nearer to the center than to any of its images.
import { describeIso } from '../motions.js';
import { I3, TAU, apply, azimuth, cross, mul, minus, near, spaces, sum, transpose, unit } from '../math.js';

// The observer is a space G, the center in it and the frame standing there,
// with matrices from local to world coordinates and back.
export function observerAt(G, center) {
  const world = G.lift(center);
  return { G, center, world, local: G.inverse(world) };
}

// A feature of the surface is seen from a frame at its point.
export const marker = (G) => (kind, point, order) => ({ kind, order, frame: G.lift(point) });

// The mirrors in the sides of a triangle, or the rotations about its corners.
export function triangular(G, corners, orders, mirrored) {
  const [a, b, c] = corners,
    mark = marker(G);
  return {
    steps: mirrored
      ? [G.mirror(a, b), G.mirror(a, c), G.mirror(b, c)]
      : corners.map((p, i) => G.rotate(p, TAU / orders[i])),
    features: corners.map((p, i) => mark(mirrored ? 'corner' : 'cone', p, orders[i])),
  };
}

// A wall bisects the segment to a neighboring center. Its normal is a
// covector, so an ordinary dot product works in all three geometries.
function bisector({ G, center }, image) {
  const [x, y, z] = minus(image, center);
  const offset = G.sgn ? G.sgn * z : -(x * (center[0] + x / 2) + y * (center[1] + y / 2));
  const distance = G.dist(center, image) / 2;
  return { distance, normal: unit([x, y, offset], 2 * G.polar(distance, 0)[0]) };
}

// Walk out from the center and keep the images whose walls show. Spherical
// groups are finite. In the plane five steps reach well past the cell.
// Compare points directly, since rounded keys can split one image in two.
export function orbit(observer, generators) {
  const { G, center, world } = observer,
    { S } = spaces;
  const steps = generators.flatMap((m) => [m, G.inverse(m)]);
  const images = [{ outward: I3, p: center, depth: 0 }];
  for (const { outward, depth } of images) {
    if (!G.sgn && depth === 5) break;
    for (const step of steps) {
      const next = mul(outward, step),
        p = apply(next, center);
      if (!images.some((i) => near(i.p, p, 1e-8))) images.push({ outward: next, p, depth: depth + 1 });
    }
  }
  const walls = images
    .slice(1)
    .map((image) => ({ ...image, ...bisector(observer, image.p) }))
    .sort((a, b) => a.distance - b.distance);
  // The normals span a cone dual to the cell, and its extreme rays are the
  // sides. (A flat cell is compact, so the horizon adds no ray.) Read rays as
  // points of a sphere. From an extreme one, looking toward the middle, all
  // the others are seen within less than half a turn.
  const points = walls.map((w) => unit(apply(transpose(world), w.normal))),
    middle = points.reduce(sum, [0, 0, 0]);
  function shows(point) {
    const view = S.inverse(S.frame(point, middle));
    const seen = points.filter((p) => p !== point).map((p) => azimuth(apply(view, p)));
    return Math.max(...seen) - Math.min(...seen) < Math.PI - 7e-7;
  }
  return walls.filter((_, i) => shows(points[i])).map((w) => w.outward);
}

// Two neighboring walls meet where both covectors vanish. An ideal corner,
// on the rim of the disc, keeps its direction and gets a finite stand-in for
// drawing. Beyond the rim the walls never meet and the cell is open.
function corner(G, a, b) {
  const p = unit(cross(a.normal, b.normal));
  if (G.sgn > 0) return G.norm(p);
  const rim = G.sgn ? 1 : Infinity,
    radius = Math.hypot(p[0], p[1]) / p[2];
  if (!(p[2] > 0 && radius < rim + 8e-7)) return;
  return radius < rim - 1e-10 ? G.norm(p) : Object.assign(G.polar(8, azimuth(p)), { ideal: true });
}

// The walls in the order of the given motions, each with a description of
// its motion and a matrix that folds a point back in. Join them by going
// round the cell as seen from the center.
export function cell(observer, faces) {
  const { G, center, local } = observer;
  const angle = (p) => azimuth(apply(local, p));
  const walls = faces.map((outward) => {
    const image = apply(outward, center);
    return {
      ...bisector(observer, image),
      bearing: angle(image),
      what: describeIso(G, outward),
      matrix: G.inverse(outward),
      outward,
    };
  });
  const ring = walls.toSorted((a, b) => a.bearing - b.bearing);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a !== b) a.to = b.from = corner(G, a, b);
  });
  const vertices = ring
    .map((w) => w.to)
    .filter(Boolean)
    .sort((p, q) => angle(p) - angle(q));
  return { walls, vertices };
}
