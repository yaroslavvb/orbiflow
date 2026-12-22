// A saved view is relative to a numbered pair of pants. The simulation
// uses a separate, view-independent frame at its Dirichlet basepoint.
import { apply, compose, flip, I3, mul, ORIGIN, rotation, sum, TAU, times } from '../../math.js';
import { beside, fold } from './group.js';
import { endNamed, innermost, placements } from './pieces.js';
import { H, inverse, slide } from './plane.js';

const right = TAU / 4;
const round = (x) => +x.toFixed(10);
const upright = (p, above) => H.frame(p, above, -right);

// Center finite funnels on a short internal geodesic. Ignore translations
// along the open cuffs since the eye would otherwise follow the rim.
function funnelCamera(home, center, central) {
  const rims = [],
    axes = [];
  const queue = [{ piece: home, hand: 1, map: I3 }],
    seen = new Set();
  for (const copy of queue) {
    const { piece, hand, map } = copy,
      at = apply(map, piece.center);
    if (seen.size > 4096) break;
    if (at[2] > Math.cosh(7)) continue;
    const key = [piece.id, hand, ...at.map((x) => Math.round(x * 1e6))].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(...beside(copy));
    for (const { kind, inside } of piece.ends)
      if (kind === 'funnel' || kind === 'halfFunnel') rims.push(apply(map, inside));
    if (piece !== home || hand < 0) continue;
    // A copy of home gives a motion of the surface. Square a glide.
    const m = H.hand(map) < 0 ? mul(map, map) : map;
    const cosh = (m[0] + m[4] + m[8] - 1) / 2;
    if (!(cosh > 1 + 1e-7)) continue;
    const axis = H.norm([m[7] + m[5], -m[6] - m[2], m[1] - m[3]]);
    const d = H.form(center, axis);
    const foot = H.norm(sum(center, times(-d, axis)));
    const rank = [Math.acosh(cosh), Math.abs(d), -foot[1], -foot[0]];
    axes.push({ axis, foot, rank, near: at[2] < Math.cosh(5.5) });
  }
  // Prefer short axes, then close ones, then a foot high and to the right.
  axes.sort((a, b) => {
    const i = a.rank.findIndex((x, j) => Math.abs(x - b.rank[j]) >= 1e-6);
    return i < 0 ? 0 : a.rank[i] - b.rank[i];
  });
  const kept = axes.filter(({ axis }) => !rims.some((n) => Math.abs(Math.abs(H.form(n, axis)) - 1) < 1e-7));
  // An inner piece of a central plan can have an axis through its middle.
  const body = central && kept.find(({ rank: [length, d] }) => d < 0.25 && length < 6.9);
  const best = body || kept.find((a) => a.near) || kept[0];
  if (!best) return H.lift(center);
  const base = H.lift(body ? center : ORIGIN);
  const pose = mul(base, H.lift(apply(inverse(base), best.foot)));
  const [x, y] = apply(inverse(pose), best.axis);
  const angle = Math.abs(x) < 1e-8 ? (center[1] >= best.foot[1] ? right : -right) : Math.atan(y / x);
  return mul(pose, rotation(angle));
}

function defaultCamera(plan, pieces, home) {
  const { orders, corners, polygon, funnels, halfFunnels, central } = plan;
  const poses = placements(pieces, home, I3);
  const list = polygon ? corners : orders;
  function point(i, ideal = polygon) {
    const end = endNamed(pieces, (polygon ? 'k' : 'f') + i);
    const p = !end.cusp ? end.vertices[0] : ideal ? end.tip : apply(end.middle, ORIGIN);
    return apply(poses.get(end.piece), p);
  }
  const points = list.map((_, i) => point(i));
  const centroid = () => H.norm(points.reduce(sum));
  // From the right angle of a triangle look into its cusp.
  const square = list.indexOf(2),
    cusp = list.indexOf(Infinity);
  if (pieces.length === 1 && list.length === 3 && square >= 0 && cusp >= 0)
    return upright(points[square], point(cusp, true));
  if (polygon) {
    // For a compact kaleidoscope stand at the strongest finite corner
    // and look toward its stronger neighbor. With only ideal corners
    // the sum of their null vectors gives the center.
    const peak = list.indexOf(Math.max(...list.filter(isFinite)));
    if (peak < 0) return upright(centroid(), points[0]);
    const next = (peak + 1) % list.length;
    return upright(points[peak], points.at(list.at(peak - 1) > list[next] ? peak - 1 : next));
  }
  const center = points.length ? centroid() : home.center;
  if ((funnels || halfFunnels) && ![...orders, ...corners].includes(Infinity))
    return funnelCamera(home, center, central && home !== pieces[0]);
  return H.lift(center);
}

export function views(plan, pieces, base, faces) {
  const at = (piece, pose) => {
    const local = placements(pieces, piece, I3).get(base.piece);
    return fold(compose(base.map, inverse(local), pose), faces);
  };
  let home = pieces[plan.root];
  if (plan.central) home = innermost(pieces);
  if (plan.doubled && home.flat) home = pieces.find((p) => !p.flat);
  const opening = plan.tube ? base.map : at(home, defaultCamera(plan, pieces, home));
  function savedView(v) {
    const parts = v.split('_'),
      turned = parts.length === 5 && parts[4] === 'f';
    const [index, a, d, b] = parts.map(Number),
      piece = pieces[index];
    // A reversed view needs a border or a crosscap.
    const complete = parts.length === 4 || (turned && plan.rims.length + plan.cross > 0);
    if (!complete || !piece || ![a, d, b].every(Number.isFinite) || d < 0 || d >= 40) return;
    // Invert the KAK factors individually, preserving the camera hand.
    return at(piece, compose(turned ? flip(1, -1) : I3, rotation(-b), slide(-d), rotation(-a)));
  }
  // The saved view of a camera, from the nearest pair of pants: the full
  // viewer reads the same words.
  function viewOf(pose) {
    const words = pieces.map((piece, index) => {
      const local = placements(pieces, piece, I3).get(base.piece);
      const seen = inverse(compose(local, inverse(base.map), pose)),
        turned = H.hand(seen) < 0;
      if (turned && !(plan.rims.length + plan.cross > 0)) return;
      const upright = turned ? mul(seen, flip(1, -1)) : seen,
        [x, y, z] = apply(upright, ORIGIN),
        d = H.dist(ORIGIN, [x, y, z]),
        a = d > 1e-9 ? Math.atan2(y, x) : 0,
        r = compose(slide(-d), rotation(-a), upright);
      return { d, word: [index, a, d, Math.atan2(r[3], r[0])].map(round).join('_') + (turned ? '_f' : '') };
    });
    return words.filter((w) => w && w.d < 40).sort((p, q) => p.d - q.d)[0]?.word;
  }
  return { opening, savedView, viewOf };
}

// Local x is tangent to the outgoing edge. A cusp's null direction
// is local (0,-1,1); its origin is on the unit-length horocycle.
function direction({ piece, kind, axis, middle, vertices: [p] }) {
  const crown = piece.twin && kind === 'corner';
  if (axis) return crown ? middle : axis;
  const ring = piece.vertices;
  const next = [...ring.slice(ring.indexOf(p)), ...ring].find((q) => H.dist(p, q) > 1e-8);
  return H.frame(p, crown ? ORIGIN : next);
}

// Place the features of the legend in the cell. Both ports of a handle are
// seen from the first. In a larger surface sub numbers the corners along one
// mirror.
export function anchors({ legend, doubled }, pieces, base, faces) {
  const poses = placements(pieces, base.piece, base.map);
  return legend.flatMap((group, fi) =>
    group.map((name, i) => {
      const { kind, order, cut } = endNamed(pieces, name),
        end = endNamed(pieces, name.replace(/p$/, 'm'));
      const frame = fold(mul(poses.get(end.piece), direction(end)), faces);
      const sub = kind === 'corner' && !doubled ? i : undefined;
      return { fi, kind, order, length: cut?.length, sub, frame };
    }),
  );
}
