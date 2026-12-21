// A saved camera is relative to a numbered pair of pants. The simulation
// uses a separate, view-independent frame at its Dirichlet basepoint.
import { apply, compose, det, horo, I3, mul, ORIGIN, rotation } from '../math.js';
import { flipY, H, inverse, middle, placements, slide, sum, times } from './pieces.js';
import { fold } from './cell.js';

function home(plan, pieces) {
  if (plan.central) return middle(pieces, () => true);
  if (plan.doubled && (plan.polygon || pieces[plan.root].flat)) {
    const i = pieces.findIndex((p) => !p.flat);
    if (i >= 0) return i;
  }
  return plan.root;
}

function point(end, poses, ideal = false) {
  const p = end.cusp ? (ideal ? end.tip : apply(mul(end.axis, horo(0.25)), ORIGIN)) : end.vertices[0];
  return apply(poses[end.id], p);
}

function upright(center, up) {
  const shift = H.lift(center);
  const [x, y] = apply(inverse(shift), up);
  return mul(shift, rotation(Math.atan2(y, x) - Math.PI / 2));
}

// Centre finite funnels on a short internal geodesic. Ignore translations
// along the open cuffs since the eye would otherwise follow the rim.
function funnelCamera(pieces, id, center, central) {
  const rims = [],
    axes = [];
  const queue = [{ id, hand: 1, map: I3 }],
    seen = new Set();
  for (const { id: y, hand, map } of queue) {
    const piece = pieces[y];
    const at = apply(map, piece.center);
    if (seen.size > 4096) break;
    if (at[2] > Math.cosh(7)) continue;
    const key = [y, hand, ...at.map((x) => Math.round(x * 1e6))].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    for (const step of piece[hand]) queue.push({ ...step, map: mul(map, step.map) });
    for (const end of piece.ends) if (end.open) rims.push(apply(map, end.inside));
    if (id !== y || hand < 0) continue;
    const m = det(map) < 0 ? mul(map, map) : map;
    const cosh = (m[0] + m[4] + m[8] - 1) / 2;
    if (!(cosh > 1 + 1e-7)) continue;
    const axis = H.norm([m[7] + m[5], -m[6] - m[2], m[1] - m[3]]);
    const d = H.form(center, axis);
    const foot = H.norm(sum(center, times(-d, axis)));
    axes.push({ axis, d, foot, length: Math.acosh(cosh), near: at[2] < Math.cosh(5.5) });
  }
  const compare = (a, b) => (Math.abs(a - b) < 1e-6 ? 0 : a - b);
  axes.sort(
    (a, b) =>
      compare(a.length, b.length) ||
      compare(Math.abs(a.d), Math.abs(b.d)) ||
      compare(b.foot[1], a.foot[1]) ||
      compare(b.foot[0], a.foot[0]),
  );
  const useful = (line) => !rims.some((n) => Math.abs(Math.abs(H.form(n, line.axis)) - 1) < 1e-7);
  const body = central && axes.find((a) => Math.abs(a.d) < 0.25 && a.length < 6.9 && useful(a));
  const best = body || axes.find((a) => a.near && useful(a)) || axes.find(useful);
  if (!best) return H.lift(center);
  const base = body ? H.lift(center) : I3;
  const pose = mul(base, H.lift(apply(inverse(base), best.foot)));
  const [x, y] = apply(inverse(pose), best.axis);
  const angle = Math.abs(x) < 1e-8 ? ((center[1] >= best.foot[1] ? 1 : -1) * Math.PI) / 2 : Math.atan(y / x);
  return mul(pose, rotation(angle));
}

function defaultCamera(plan, pieces, ends, poses, id) {
  const { orders, corners, polygon, halfFunnels } = plan;
  // For a compact kaleidoscope stand at the strongest finite corner
  // and look toward its stronger neighbour. With three ideal corners
  // the sum of the null vectors gives the centre.
  const mirrored = polygon && !halfFunnels;
  const list = mirrored ? corners : orders;
  const points = list.map((_, i) => point(ends.get((mirrored ? 'k' : 'f') + i), poses, mirrored));
  const right = list.indexOf(2),
    cusp = list.indexOf(Infinity);
  if (list.length === 3 && right >= 0 && cusp >= 0 && (mirrored || pieces.length === 1))
    return upright(points[right], point(ends.get((mirrored ? 'k' : 'f') + cusp), poses, true));
  if (mirrored) {
    let peak = -1;
    list.forEach((n, i) => {
      if (isFinite(n) && n > (list[peak] ?? 0)) peak = i;
    });
    if (peak < 0) return upright(H.norm(points.reduce(sum)), points[0]);
    const prev = (peak + list.length - 1) % list.length,
      next = (peak + 1) % list.length;
    return upright(points[peak], points[list[prev] > list[next] ? prev : next]);
  }
  const center = points.length ? H.norm(points.reduce(sum)) : pieces[id].center;
  if ((plan.funnels || plan.halfFunnels) && !orders.includes(Infinity) && !corners.includes(Infinity))
    return funnelCamera(pieces, id, center, plan.central && id);
  return H.lift(center);
}

export function cameras(plan, pieces, ends, root, faces) {
  const at = (id, pose) => {
    const base = pieces.length ? placements(pieces, id, I3)[root.id] : I3;
    return fold(compose(root.map, inverse(base), pose), faces);
  };
  const id = home(plan, pieces);
  const opening = pieces.length
    ? at(id, defaultCamera(plan, pieces, ends, placements(pieces, id, I3), id))
    : root.map;
  function camera(v) {
    const parts = String(v || '').split('_');
    const [index, a, d, b] = parts.map(Number);
    const flip = parts.length === 5 && parts[4] === 'f';
    if (
      !(parts.length === 4 || flip) ||
      ![a, d, b].every(Number.isFinite) ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= Math.max(1, pieces.length) ||
      d < 0 ||
      d >= 40 ||
      (flip && !(plan.borders.length || plan.cross))
    )
      return opening;
    // Invert the KAK factors individually, preserving the camera hand.
    return at(index, compose(flip ? flipY : I3, rotation(-b), slide(-d), rotation(-a)));
  }
  return { opening, camera };
}

// Local x is tangent to the outgoing edge. A cusp's null direction
// is local (0,-1,1); its origin is on the unit-length horocycle.
function direction(piece, end) {
  const crown = piece.twin && end.type === 'k';
  if (end.axis) return crown ? mul(end.axis, horo(0.25)) : end.axis;
  const p = end.vertices[0];
  if (crown) return H.frame(p, ORIGIN);
  const ring = piece.vertices;
  const i = ring.indexOf(p);
  for (let k = 1; k < ring.length; k++) {
    const q = ring[(i + k) % ring.length];
    if (H.dist(p, q) > 1e-8) return H.frame(p, q);
  }
  return H.lift(p);
}

export function anchors(plan, pieces, ends, root, faces) {
  const poses = placements(pieces, root.id, root.map);
  const out = [];
  let fi = 0;
  function frame(label) {
    const end = ends.get(label);
    return fold(mul(poses[end.id], direction(pieces[end.id], end)), faces);
  }
  function mark(label, sub) {
    const { type, order, cusp } = ends.get(label);
    const kind = type === 'k' ? (cusp ? 'ideal-corner' : 'corner') : cusp ? 'cusp' : 'cone';
    out.push({ fi, kind, order, sub, D: frame(label) });
  }
  function line(tag, kind) {
    const index = plan.cuts.findIndex((c) => c.tag === tag);
    const handle = kind === 'port';
    const D = frame('c' + (index + 1) + (handle ? 'm' : ''));
    out.push({ fi: fi++, kind, D });
    if (handle) out.push({ fi: fi++, kind: 'round', D });
  }
  plan.orders.forEach((_, i) => {
    mark('f' + i);
    fi++;
  });
  if (plan.doubled) {
    plan.corners.forEach((_, i) => {
      mark('k' + i);
      fi++;
    });
    for (let i = 0; i < plan.halfFunnels; i++) line('h' + i, 'halfFunnel');
    for (const { tag } of plan.cuts) {
      if (tag[0] === 'm') line(tag, plan.funnels ? 'funnel' : 'mirror');
    }
  } else {
    for (let i = 0; i < plan.handles; i++) line('o' + i, 'port');
    let k = 0;
    plan.borders.forEach((cs, i) => {
      if (!cs.length) line('m' + i, i < plan.funnels ? 'funnel' : 'mirror');
      else {
        cs.forEach((_, j) => mark('k' + k++, j));
        fi++;
      }
    });
  }
  for (let i = 0; i < plan.cross; i++) line('x' + i, 'cross');
  return out;
}
