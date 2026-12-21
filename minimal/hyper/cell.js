// A finite presentation comes straight from the gluing graph. Taking a
// step and undoing the chosen route to its destination is a based loop.
// The two hands of a piece are distinct graph vertices, even for one
// pair of pants. A final reflection accounts for a doubled boundary.
import { compose, mul, rotation } from '../math.js';
import { H, flipX, flipY, inverse, middle, slide, sum, times } from './pieces.js';

export function origin(plan, pieces) {
  let id = plan.doubled && plan.orders.length ? pieces.findIndex((p) => p.twin && !p.flat) : -1;
  if (id < 0) id = middle(pieces, (p) => !p.collar && !p.flat);
  if (id < 0) id = pieces.findIndex((p) => !p.collar);
  if (id < 0)
    id = Math.max(
      0,
      pieces.findIndex((p) => !p.flat),
    );
  const { center, vertices, flat } = pieces[id];
  // These barycentric weights are part of the saved-view convention.
  // An asymmetric basepoint avoids nontrivial stabilizers.
  const a = vertices[0],
    b = vertices[Math.floor(vertices.length / 2)];
  const v = flat ? [a[0] - center[0], 0, a[2] - center[2]] : sum(a, times(-1, center));
  const delta = flat ? [0, 0.15, 0] : times(0.059, sum(b, times(-1, center)));
  const point = H.norm(sum(center, sum(times(0.137, v), delta)));
  return { id, map: inverse(H.lift(point)) };
}

// Compose large motions through their 2 × 2 disk representatives.
// A disk map z → (a z + b)/(conj(b) z + conj(a)) has coefficients of
// size exp(d/2), avoiding most cancellation when long steps undo one
// another. A reflection additionally conjugates z before the map.
function disk(m) {
  const sign = m[0] * m[4] < m[1] * m[3] ? -1 : 1;
  const angle = Math.atan2(m[3] - sign * m[1], m[0] + sign * m[4]) / 2;
  const c = Math.cos(angle),
    s = Math.sin(angle),
    h = Math.sqrt((1 + m[8]) / 2);
  return [h * c, h * s, (c * m[2] + s * m[5]) / (2 * h), (c * m[5] - s * m[2]) / (2 * h), sign];
}
export function product(m, n) {
  if (m[8] * n[8] < 100) return mul(m, n);
  const [a, b, c, d, p] = disk(m),
    [e, f, g, h, q] = disk(n);
  const u = a * e + c * g + p * (d * h - b * f);
  const v = b * e + d * g + p * (a * f - c * h);
  const x = a * g + c * e + p * (d * f - b * h);
  const y = b * g + d * e + p * (a * h - c * f);
  const k = p * q;
  const aa = u * u - v * v,
    bb = x * x - y * y;
  return [
    aa + bb,
    2 * k * (x * y - u * v),
    2 * (u * x - v * y),
    2 * (u * v + x * y),
    k * (aa - bb),
    2 * (u * y + v * x),
    2 * (u * x + v * y),
    2 * k * (u * y - v * x),
    u * u + v * v + x * x + y * y,
  ];
}

// Choose nearby lifts first to avoid cancellations along long cuffs.
export function loops(plan, pieces, root) {
  const first = { ...root, hand: 1 };
  const key = ({ id, hand }) => (id + 1) * hand;
  const lifts = new Map(),
    candidates = [first],
    group = [];
  while (candidates.length) {
    const state = candidates.pop();
    const previous = lifts.get(key(state));
    if (previous) {
      group.push(product(state.map, inverse(previous)));
      continue;
    }
    lifts.set(key(state), state.map);
    for (const step of pieces[state.id][state.hand]) {
      const map = product(state.map, step.map);
      const [x, y, z] = pieces[step.id].center;
      candidates.push({ ...step, map, rank: x * map[6] + y * map[7] + z * map[8] });
    }
    candidates.sort((a, b) => b.rank - a.rank);
  }
  if (plan.doubled) {
    const other = pieces[root.id].twin ? product(root.map, flipX) : lifts.get(-key(first));
    group.push(product(other, inverse(root.map)));
  }
  return group;
}

// With coordinates far from the origin, normalizing by z²−x²−y²
// loses digits. Recover the two rotations from the spatial components
// of the image and preimage instead.
function regular(m) {
  if (m[8] < 100) return H.fix(m);
  const sign = m[0] * m[4] < m[1] * m[3] ? -1 : 1;
  const bearing = Math.atan2(m[5], m[2]);
  const twist = Math.atan2(-sign * m[7], m[6]);
  const result = compose(rotation(bearing), slide(Math.acosh(m[8])), rotation(twist));
  return sign < 0 ? product(result, flipY) : result;
}

// In Klein coordinates the bisector between O and gO is a chord
// ux+vy=r. Keep its exact interval in the unit disk, including cusps.
function bisector(matrix) {
  const m = regular(matrix);
  const s = Math.hypot(m[2], m[5]);
  return { m, u: m[2] / s, v: m[5] / s, r: s / (1 + m[8]) };
}

function visible(line, others) {
  const { u, v, r } = line;
  let hi = Math.sqrt(2 / (1 + line.m[8])),
    lo = -hi;
  for (const side of others) {
    if (side === line) continue;
    const slope = u * side.v - v * side.u;
    const gap = side.r - r * (u * side.u + v * side.v);
    if (slope > 1e-12) hi = Math.min(hi, gap / slope);
    else if (slope < -1e-12) lo = Math.max(lo, gap / slope);
    else if (gap < -1e-10) return false;
    if (lo + 1e-8 >= hi) return false;
  }
  return true;
}

// The same chord can arrive from two words, including a long word
// followed by its inverse. Tighten the tolerance near the ideal boundary.
function same(a, b) {
  const scale = Math.max(a.m[8], b.m[8]);
  const eps = Math.max(1e-8, 1e-6 / Math.sqrt(scale));
  return Math.hypot(a.u - b.u, a.v - b.v) < eps && Math.abs(a.r - b.r) < eps;
}
function refine(current, candidates) {
  const lines = current.slice();
  candidates.sort((a, b) => a[8] - b[8]);
  for (const m of candidates) {
    // Discard numerical residues of relations before dividing by the
    // displacement. This cut-off also bounds the smallest resolvable cell.
    if (!(m[8] > 1 + 1e-6)) continue;
    const line = bisector(m);
    if (lines.some((other) => same(line, other))) continue;
    if (visible(line, lines)) lines.push(line);
  }
  const boundary = lines.filter((line) => visible(line, lines));
  // A side and its mate are required together, even when a near-zero
  // overlap made just one of them survive the visibility tolerance.
  for (const line of boundary.slice()) {
    const mate = bisector(inverse(line.m));
    if (!boundary.some((other) => same(mate, other))) boundary.push(mate);
  }
  return boundary;
}

// Descend to the image whose origin is nearest the basepoint.
export function fold(matrix, faces) {
  for (let steps = 0; steps < 256; steps++) {
    let z = matrix[8],
      best;
    for (const m of faces) {
      const d = m[8] * matrix[8] - m[2] * matrix[2] - m[5] * matrix[5];
      if (d < z) {
        best = m;
        z = d;
      }
    }
    if (z >= matrix[8] * (1 - 1e-9)) return regular(matrix);
    matrix = product(inverse(best), matrix);
  }
  throw Error('Could not locate this view in the hyperbolic cell.');
}

// Close the sides under pairwise products. A long original loop can
// disappear behind shorter ones before its remaining syllables have
// become sides. Feed its reduced remainder back into the construction.
export function dirichlet(group) {
  let sides = refine(
    [],
    group.flatMap((g) => [g, inverse(g)]),
  );
  for (let pass = 0; pass < 40; pass++) {
    if (!sides.length || sides.length > 256) break;
    const faces = sides.map((s) => s.m);
    const candidates = group.map((g) => fold(g, faces));
    for (const a of faces) for (const b of faces) candidates.push(product(a, b));
    const next = refine(sides, candidates);
    if (sides.length === next.length && next.every((s) => sides.some((l) => same(s, l)))) {
      return faces.sort((a, b) => a[8] - b[8] || Math.atan2(a[5], a[2]) - Math.atan2(b[5], b[2]));
    }
    sides = next;
  }
  throw Error('Could not construct a finite set of hyperbolic cell sides.');
}
