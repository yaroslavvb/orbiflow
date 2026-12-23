// The frames of a hyperbolic surface in its cell: the opening, the saved views
// of the full app and the features. Each is known in the frame of a pair of
// pants first, and then folded home.
import { I3, ORIGIN, TAU, apply, azimuth, compose, flip, mul, rotation, sum, times } from '../../math.js';
import { beside, descend } from './group.js';
import { endNamed, innermost, placements } from './pieces.js';
import { H, inverse, slide } from './plane.js';

const right = TAU / 4;
const standing = (p, above) => H.frame(p, above, -right);

// The closed geodesics near the home piece, each as the axis of a motion that
// brings a copy of the piece to another. Leave out those along the rim of a
// funnel, since the eye would otherwise follow the rim.
function geodesics(home, center) {
  const rims = [];
  const axes = [];
  const queue = [{ piece: home, hand: 1, map: I3 }];
  const seen = new Set();
  for (const copy of queue) {
    const { piece, hand, map } = copy;
    const at = apply(map, piece.center);
    if (seen.size > 4096) break;
    if (at[2] > Math.cosh(7)) continue;
    const key = [piece.id, hand, ...at.map((x) => Math.round(x * 1e6))].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(...beside(copy));
    for (const { kind, inside } of piece.ends)
      if (kind === 'funnel' || kind === 'halfFunnel') rims.push(apply(map, inside));
    if (piece !== home || hand < 0) continue;
    // Square a glide. The skew part of a motion gives its axis.
    const m = H.hand(map) < 0 ? mul(map, map) : map;
    const cosh = (m[0] + m[4] + m[8] - 1) / 2;
    if (!(cosh > 1 + 1e-7)) continue;
    const axis = H.norm([m[7] + m[5], -m[6] - m[2], m[1] - m[3]]);
    const d = H.form(center, axis);
    const foot = H.norm(sum(center, times(-d, axis)));
    axes.push({ axis, foot, length: Math.acosh(cosh), away: Math.abs(d), near: at[2] < Math.cosh(5.5) });
  }
  return axes.filter(({ axis }) => !rims.some((n) => Math.abs(Math.abs(H.form(n, axis)) - 1) < 1e-7));
}

// Stand at the foot of a short closed geodesic, with the line upright.
function funnelCamera(home, center, central) {
  // Prefer short axes, then close ones, then a foot high and to the right.
  const rank = ({ length, away, foot }) => [length, away, -foot[1], -foot[0]];
  const axes = geodesics(home, center).sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((v, j) => Math.abs(v - y[j]) >= 1e-6);
    return i < 0 ? 0 : x[i] - y[i];
  });
  // An inner piece of a central plan can have an axis through its middle.
  const body = central && axes.find(({ away, length }) => away < 0.25 && length < 6.9);
  const best = body || axes.find((a) => a.near) || axes[0];
  if (!best) return H.lift(center);
  const base = H.lift(body ? center : ORIGIN);
  const pose = mul(base, H.lift(apply(inverse(base), best.foot)));
  const [x, y] = apply(inverse(pose), best.axis);
  const angle = Math.abs(x) < 1e-8 ? (center[1] >= best.foot[1] ? right : -right) : Math.atan(y / x);
  return mul(pose, rotation(angle));
}

function defaultCamera(plan, pieces, home) {
  const { orders, corners, polygon, funnels, halfFunnels, central } = plan;
  const poses = placements(home, I3);
  const list = polygon ? corners : orders;
  function point(i, ideal = polygon) {
    const end = endNamed(pieces, (polygon ? 'k' : 'f') + i);
    const p = !end.cusp ? end.vertices[0] : ideal ? end.tip : apply(end.middle, ORIGIN);
    return apply(poses.get(end.piece), p);
  }
  const points = list.map((_, i) => point(i));
  const centroid = () => H.norm(points.reduce(sum));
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
    if (peak < 0) return standing(centroid(), points[0]);
    const next = (peak + 1) % list.length;
    return standing(points[peak], points.at(list.at(peak - 1) > list[next] ? peak - 1 : next));
  }
  const center = points.length ? centroid() : home.center;
  if ((funnels || halfFunnels) && ![...orders, ...corners].includes(Infinity))
    return funnelCamera(home, center, central && home !== pieces[0]);
  return H.lift(center);
}

export function views(plan, pieces, base, faces) {
  const lift = (piece) => mul(base.map, inverse(placements(piece, I3).get(base.piece)));
  const at = (piece, pose) => descend(mul(lift(piece), pose), faces);
  let home = plan.central ? innermost(pieces) : pieces[plan.root];
  if (plan.doubled && home.flat) home = pieces.find((p) => !p.flat);
  const opening = plan.tube ? base.map : at(home, defaultCamera(plan, pieces, home));

  // A border or a crosscap can turn a view over.
  const twoSided = !(plan.rims.length + plan.cross);

  // A saved view is the number of a piece with an angle, a distance and an
  // angle. Invert these factors individually, preserving the camera hand.
  function savedView([index, a, d, b, ...rest], turned) {
    const piece = pieces[index];
    if (!piece || rest.length || (turned && twoSided)) return;
    if (![a, d, b].every(Number.isFinite) || d < 0 || d >= 40) return;
    return at(piece, compose(flip(1, turned ? -1 : 1), rotation(-b), slide(-d), rotation(-a)));
  }
  // The same numbers for a camera, from the nearest piece.
  function viewOf(pose) {
    const turned = H.hand(pose) < 0;
    if (turned && twoSided) return;
    const found = pieces.map((piece, index) => {
      const seen = compose(inverse(pose), lift(piece), flip(1, turned ? -1 : 1));
      const p = apply(seen, ORIGIN);
      const d = H.dist(ORIGIN, p);
      const a = d > 1e-9 ? azimuth(p) : 0;
      const [x, , , y] = compose(slide(-d), rotation(-a), seen);
      return [index, a, d, Math.atan2(y, x)];
    });
    const [numbers] = found.filter(([, , d]) => d < 40).sort((p, q) => p[2] - q[2]);
    return numbers && { numbers, turned };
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

// Place the features in the cell. Both ports of a handle are seen from the first.
// In a larger surface `along` numbers the corners of one mirror.
export function featuresOf({ features, doubled }, pieces, base, faces) {
  const poses = placements(base.piece, base.map);
  return features.flatMap((group, number) =>
    group.map(({ name }, i) => {
      const { kind, order, cut } = endNamed(pieces, name);
      const end = endNamed(pieces, name.replace(/p$/, 'm'));
      const frame = descend(mul(poses.get(end.piece), frameOf(end)), faces);
      const along = kind === 'corner' && !doubled ? i : undefined;
      return { number, kind, order, length: cut?.length, along, frame };
    }),
  );
}
