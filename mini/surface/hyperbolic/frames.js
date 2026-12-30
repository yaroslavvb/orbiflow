// The frames of a hyperbolic surface in its cell: the opening, the saved views
// of the full app and the features. Each is known in the frame of a pair of
// pants first, and `at` folds it home.
import { I3, ORIGIN, TAU, apply, azimuth, compose, flip, leastBy, placeOf, rotation } from '../../math.js';
import { placements } from './pieces.js';
import { H, inverse, slide } from './plane.js';

const endNamed = (pieces, name) => pieces.flatMap((p) => p.ends).find((e) => e.name === name);
const standing = (p, above) => H.frame(p, above, -TAU / 4);

function defaultCamera(plan, pieces, root) {
  const { orders, corners, polygon } = plan;
  const poses = placements(root, I3);
  const list = polygon ? corners : orders;
  function point(i, ideal = polygon) {
    const end = endNamed(pieces, (polygon ? 'corner' : 'cone') + i);
    const p = !end.cusp ? end.vertices[0] : ideal ? end.tip : placeOf(end.middle);
    return apply(poses.get(end.piece), p);
  }
  const points = list.map((_, i) => point(i));
  // From the right angle of a triangle look into its cusp.
  const square = list.indexOf(2);
  const cusp = list.indexOf(Infinity);
  if (pieces.length === 1 && list.length === 3 && square >= 0 && cusp >= 0)
    return standing(points[square], point(cusp, true));
  if (polygon) {
    // For a compact kaleidoscope stand at the strongest finite corner
    // and look toward its stronger neighbor. With only ideal corners
    // the sum of their null vectors gives the center.
    const peak = list.indexOf(Math.max(...list.filter(isFinite)));
    if (peak < 0) return standing(H.middle(points), points[0]);
    const next = (peak + 1) % list.length;
    return standing(points[peak], points.at(list.at(peak - 1) > list[next] ? peak - 1 : next));
  }
  return H.lift(points.length ? H.middle(points) : root.center);
}

export function views(plan, pieces, poses, at) {
  // The collar about a cone of order two is flat. Then look from the first piece that is not.
  let root = pieces[plan.root];
  if (plan.doubled && root.flat) root = pieces.find((p) => !p.flat);
  const opening = at(root, defaultCamera(plan, pieces, root));

  // A border or a crosscap can turn a view over.
  const twoSided = !(plan.funnels + plan.mirrors.length + plan.cross);

  // A saved view is the number of a piece with an angle, a distance and an angle. It stands where that piece does, which
  // can be some walls away from the cell. Farther out than this no digits would be left for the way home.
  function savedView([index, a, d, b, ...rest], turned) {
    const piece = pieces[index];
    if (!piece || rest.length || (turned && twoSided)) return;
    if (![a, d, b].every(Number.isFinite) || d < 0 || d >= 20) return;
    const there = compose(rotation(a), slide(d), rotation(b), flip(1, turned ? -1 : 1));
    return compose(poses.get(piece), inverse(there));
  }
  // The same numbers for a camera, from the nearest piece.
  function viewOf(pose) {
    const turned = H.hand(pose) < 0;
    if (turned && twoSided) return;
    const found = pieces.map((piece, index) => {
      const seen = compose(inverse(pose), poses.get(piece), flip(1, turned ? -1 : 1));
      const p = placeOf(seen);
      const d = H.dist(ORIGIN, p);
      const a = d > 1e-9 ? azimuth(p) : 0;
      const [x, , , y] = compose(slide(-d), rotation(-a), seen);
      return [index, a, d, Math.atan2(y, x)];
    });
    return { numbers: leastBy(found, ([, , d]) => d), turned };
  }
  return { opening, savedView, viewOf };
}

// The frame of a feature at its end of a piece. It looks along the next edge. That of a
// cusp stands on the horocycle of length one and has the cusp at TIP.
function frameOf({ piece, kind, axis, middle, vertices: [p] }) {
  const crown = piece.twin && kind === 'corner';
  if (axis) return crown ? middle : axis;
  const ring = piece.vertices;
  const next = [...ring.slice(ring.indexOf(p)), ...ring].find((q) => H.dist(p, q) > 1e-8);
  return H.frame(p, crown ? ORIGIN : next);
}

// Place the features in the cell. The two ports of a handle share a name, and so the frame of the first.
export function featuresOf({ features }, pieces, at) {
  return features.flatMap((group, number) =>
    group.map(({ name, kind, order, cut }) => {
      const end = endNamed(pieces, name);
      return { number, kind, order, length: cut?.length, frame: at(end.piece, frameOf(end)) };
    }),
  );
}
