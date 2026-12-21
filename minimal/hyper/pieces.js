// A hyperbolic pair of pants is two copies of a generalized triangle.
// An ordinary vertex is a cone, an ideal vertex is a cusp, and a vertex
// outside the disk is replaced by its polar line, the geodesic cuff.
// Work in the hyperboloid throughout, with line normals pointing out.
import { apply, compose, cross, geometry, horo, invIso, mul, ORIGIN, transpose } from '../math.js';
import { readEnd } from './plan.js';

export const H = geometry('H');
export const inverse = (m) => invIso('H', m);
export const slide = (distance) => H.lift(H.polar(distance, 0));
export const flipX = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
export const flipY = [1, 0, 0, 0, -1, 0, 0, 0, 1];
export const sum = (a, b) => a.map((x, i) => x + b[i]);
export const times = (s, v) => v.map((x) => s * x);
const minus = (v) => times(-1, v);
const dual = (v) => [v[0], v[1], -v[2]];
const perpendicular = (a, b) => dual(cross(a, b));
const frame = (p, t) => transpose([...t, ...perpendicular(p, t), ...p]);
const reflection = (n) => n.flatMap((x, i) => dual(n).map((y, j) => Number(i === j) - 2 * x * y));

function endpoint(plan, label) {
  const { type, number, side } = readEnd(label);
  const cut = type === 'c' && plan.cuts[number - 1];
  const order = cut ? null : (type === 'k' ? plan.corners : plan.orders)[number];
  const cusp = order === Infinity;
  const a = cut ? cut.length / 2 : Math.PI / order;
  return {
    label,
    type,
    number,
    side,
    cut,
    order,
    cusp,
    c: cut ? Math.cosh(a) : order === 2 ? 0 : Math.cos(a),
    s: cut ? Math.sinh(a) : cusp ? 1 : Math.sin(a),
  };
}

// Put the seam joining ends 0 and 1 on y=0 with its midpoint at the
// origin. From <n_i,n_j> = -c_k for the outward unit normals, solve for
// their x and z components. For a cusp measure up to a unit horocycle.
function normals([a, b, c]) {
  const u = (a.c * b.c + c.c) / (a.s * b.s);
  const distance =
    a.cusp || b.cusp ? Math.log(2 * u) : !!a.cut !== !!b.cut ? Math.asinh(u) : Math.acosh(Math.max(u, 1));
  const d = distance / 2,
    x = Math.cosh(d),
    z = Math.sinh(d);
  function oblique(e, direction) {
    if (e.cusp) return [(direction * Math.exp(d)) / 2, 1, Math.exp(d) / 2];
    return [direction * e.s * (e.cut ? z : x), e.c, e.s * (e.cut ? x : z)];
  }
  return [oblique(b, 1), oblique(a, -1), [0, -1, 0]];
}

function corner(e, inward, outward) {
  // At a genuine corner the two adjacent lines intersect. Otherwise the
  // first point of the cap has tangent -inward, and is on the incoming
  // line. The other point is reached by following the cap for half a lap.
  if (e.cut) {
    const p = times(1 / e.s, sum(outward, times(e.c, inward)));
    const q = times(1 / e.s, sum(inward, times(e.c, outward)));
    const axis = frame(p, minus(inward));
    const middle = frame(H.norm(sum(inward, outward)), H.norm(sum(outward, minus(inward))));
    return { ...e, axis, middle, inside: apply(middle, [0, 1, 0]), vertices: [p, q] };
  }
  if (e.cusp) {
    // The common null direction has scale fixed by the half-lap length
    // 1/2. Project a finite point to <p,tip>=-1 along this direction.
    const tip = times(2, sum(inward, outward));
    const u = times(1 / tip[2], sum(ORIGIN, times(inward[2], inward)));
    const p = sum(u, times((1 + H.form(u, u)) / 2, tip));
    const axis = frame(p, minus(inward));
    const q = apply(mul(axis, horo(0.5)), ORIGIN);
    const vertices = [p, q].map((v) => sum(times(0.5, v), times(0.75, tip)));
    return { ...e, axis, tip, vertices };
  }
  const v = H.norm(perpendicular(inward, outward));
  return { ...e, vertices: [v[2] < 0 ? minus(v) : v] };
}

function piece(plan, labels) {
  const marks = labels.map((label) => endpoint(plan, label));
  if (marks.reduce((s, e) => s + (e.cut ? 0 : 1 / e.order), 0) >= 1 - 1e-12 && !marks.some((e) => e.cut))
    throw Error('Invalid cone angles for a hyperbolic triangle.');
  const seams = normals(marks);
  const ends = marks.map((e, i) => corner(e, seams[(i + 1) % 3], seams[(i + 2) % 3]));
  const vertices = ends.flatMap((e) => e.vertices),
    center = H.norm(vertices.reduce(sum));
  const flat = ends.filter((e) => e.order === 2).length === 2;
  const twin = ends[1].side === 't';
  const collar = twin || ends.some((e) => e.type === 'k');
  const sides = [...seams, ...ends.filter((e) => e.cut).map((e) => minus(e.inside))];
  return { ends, vertices, center, flat, twin, collar, sides, mirrors: seams.map(reflection) };
}

// Distances in turns around a cuff. Each side occupies [0,1/2] in its
// own frame. At a nonzero twist the interval generally hits both halves
// of the other pair of pants. Only positive overlaps make neighbours.
function sew(a, b) {
  const { twist, length } = a.cut;
  const across = (s, sign) =>
    compose(
      a.middle,
      slide((s + (sign - 1) / 4) * length),
      [sign, 0, 0, 0, -1, 0, 0, 0, 1],
      inverse(b.middle),
    );
  a.other = b;
  a.bridge = across(0.5 + twist, -1);
  for (const front of [1, -1]) {
    const adjacent = [];
    for (const back of [1, -1]) {
      const sign = -front * back;
      const target = sign === 1 ? 0 : 0.5;
      const s = front * (0.5 + twist);
      const near = Math.round(target - s);
      for (let k = near - 1; k <= near + 1; k++) {
        if (Math.abs(s + k - target) < 0.5 - 1e-10)
          adjacent.push({ id: b.id, hand: back, map: across(s + k, sign), edge: a });
      }
    }
    a[front] = adjacent;
  }
}

function links(piece, id, hand) {
  const steps = piece.mirrors.map((map) => ({ id, hand: -hand, map }));
  for (const edge of piece.ends) {
    if (!edge.cut || edge.open) continue;
    if (edge.tag === 'm') {
      steps.push({ id, hand, map: reflection(edge.inside) });
    } else if (edge.tag === 'x') {
      const map = compose(edge.middle, flipX, flipY, inverse(edge.middle));
      steps.push({ id, hand: -hand, map });
    } else if (edge.side === 't') {
      for (const step of piece.ends[0][hand]) steps.push({ ...step, map: mul(flipX, step.map), edge });
    } else {
      steps.push(...edge[hand]);
    }
  }
  return steps;
}

export function assemble(plan) {
  const pieces = plan.parts.map((labels) => piece(plan, labels));
  const ends = new Map();
  const cuffs = plan.cuts.map(() => []);
  pieces.forEach((piece, id) => {
    for (const edge of piece.ends) {
      edge.id = id;
      if (edge.cut) {
        edge.tag = edge.cut.tag[0];
        edge.open = edge.tag === 'h' || (edge.tag === 'm' && +edge.cut.tag.slice(1) < plan.funnels);
        if (edge.side !== 't') cuffs[edge.number - 1].push(edge);
      }
      if (!ends.has(edge.label)) ends.set(edge.label, edge);
    }
  });
  for (const [a, b] of cuffs) {
    if (b) {
      sew(a, b);
      sew(b, a);
    }
  }
  pieces.forEach((piece, id) => {
    piece[1] = links(piece, id, 1);
    piece[-1] = links(piece, id, -1);
  });
  return { pieces, ends };
}

// One lift of each piece, fixed by the first shortest path from the root.
// The order of ports on a piece determines the tie-break for saved views.
export function placements(pieces, root, start) {
  const queue = [root],
    pose = [];
  pose[root] = start;
  for (const id of queue) {
    for (const e of pieces[id].ends) {
      if (!e.other || pose[e.other.id]) continue;
      pose[e.other.id] = mul(pose[id], e.bridge);
      queue.push(e.other.id);
    }
  }
  if (queue.length !== pieces.length) throw Error('Invalid cut plan. Some pieces are disconnected.');
  return pose;
}

export function middle(pieces, eligible) {
  const reach = (start) => {
    const queue = [start],
      seen = new Set(queue);
    let n = 0,
      depth = -1;
    while (n < queue.length) {
      depth++;
      const limit = queue.length;
      while (n < limit) {
        for (const { other } of pieces[queue[n++]].ends) {
          if (other && !seen.has(other.id)) {
            queue.push(other.id);
            seen.add(other.id);
          }
        }
      }
    }
    return depth;
  };
  let chosen = -1,
    best = Infinity;
  pieces.forEach((piece, id) => {
    if (!eligible(piece)) return;
    const d = reach(id);
    if (d < best) {
      best = d;
      chosen = id;
    }
  });
  return chosen;
}
