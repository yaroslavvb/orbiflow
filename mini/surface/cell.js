// Find the cell, every point that is nearer to the center than to any of its images.
import { describeIso } from '../motions.js';
import {
  I3,
  TAU,
  apply,
  azimuth,
  clamp,
  cross,
  minus,
  mul,
  near,
  spaces,
  sum,
  total,
  transpose,
  unit,
} from '../math.js';

// A feature of the surface is seen from a frame at its point.
export const marker = (G) => (kind, point, order) => ({ kind, order, frame: G.lift(point) });

// The mirrors in the sides of a triangle, or the rotations about its corners.
export function triangular(G, corners, orders, mirrored) {
  const [a, b, c] = corners;
  const mark = marker(G);
  return {
    steps: mirrored
      ? [G.mirror(a, b), G.mirror(a, c), G.mirror(b, c)]
      : corners.map((p, i) => G.rotate(p, TAU / orders[i])),
    features: corners.map((p, i) => mark(mirrored ? 'corner' : 'cone', p, orders[i])),
    tile: [corners, orders],
  };
}

// A wall bisects the segment to a neighboring center. Its normal is a
// covector, so an ordinary dot product works in all three geometries.
function bisector({ G, center }, image) {
  const [x, y, z] = minus(image, center);
  const offset = G.curvature ? G.curvature * z : -(x * (center[0] + x / 2) + y * (center[1] + y / 2));
  const distance = G.dist(center, image) / 2;
  return { distance, normal: unit([x, y, offset], 2 * G.sine(distance)) };
}

// Walk out from the center and keep the motions to those images whose walls show.
// Spherical groups are finite. In the plane five steps reach well past the cell.
// Compare points directly, since rounded keys can split one image in two.
function facesOf(observer, generators) {
  const { G, center, world } = observer;
  const { S } = spaces;
  const steps = generators.flatMap((m) => [m, G.inverse(m)]);
  const images = [{ outward: I3, p: center, depth: 0 }];
  for (const { outward, depth } of images) {
    if (!G.curvature && depth === 5) break;
    for (const step of steps) {
      const next = mul(outward, step);
      const p = apply(next, center);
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
  const points = walls.map((w) => unit(apply(transpose(world), w.normal)));
  const middle = points.reduce(sum, [0, 0, 0]);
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
  if (G.curvature > 0) return G.norm(p);
  const rim = G.curvature ? 1 : Infinity;
  const radius = Math.hypot(p[0], p[1]) / p[2];
  if (!(p[2] > 0 && radius < rim + 8e-7)) return;
  return radius < rim - 1e-10 ? G.norm(p) : Object.assign(G.polar(8, azimuth(p)), { ideal: true });
}

// The angles of a closed cell in the hyperbolic plane tell its area.
export function areaOf({ G, walls }) {
  const angle = ({ normal, to }, next) =>
    to.ideal ? 0 : Math.PI - Math.acos(clamp(G.form(normal, next.normal), -1, 1));
  const ring = walls.toSorted((a, b) => a.azimuth - b.azimuth);
  return Math.PI * (walls.length - 2) - total(ring.map((a, i) => angle(a, ring[(i + 1) % ring.length])));
}

// The cell of a center in the space G, with the frame that stands there, as
// matrices from local to world coordinates and back. The walls are in the order
// of the faces, each with a description of the motion outward to the neighbor and
// the one inward, which folds a point back. Join them by going round the cell.
export function cellOf(G, { center, steps, faces }) {
  const world = G.lift(center);
  const local = G.inverse(world);
  const observer = { G, center, world, local };
  const angle = (p) => azimuth(apply(local, p));
  const walls = (faces ?? facesOf(observer, steps)).map((outward) => {
    const image = apply(outward, center);
    return {
      ...bisector(observer, image),
      azimuth: angle(image),
      what: describeIso(G, outward),
      outward,
      inward: G.inverse(outward),
    };
  });
  const ring = walls.toSorted((a, b) => a.azimuth - b.azimuth);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a !== b) a.to = b.from = corner(G, a, b);
  });
  const vertices = ring
    .map((w) => w.to)
    .filter(Boolean)
    .sort((p, q) => angle(p) - angle(q));
  return { ...observer, walls, vertices };
}
