// Name an isometry by what it leaves in place.
//   turn          a center, with the angle and order around it
//   slide, glide  an axis, with the length of a step along it
//   mirror        an axis
//   roto          both, a glide around the equator of its center
//   limit         an ideal point, called at
// An axis is a covector, like the normal of a wall, and vanishes on its line.
import { I3, ORIGIN, TAU, apply, cross, dot, minus, near, rows, sum, times, unit } from './math.js';

// A rotation through 2πa/b has order b, even when a > 1.
function orderOf(angle) {
  for (let n = 1; n <= 1024; n++) {
    const d = (n * angle) / TAU;
    if (Math.abs(d - Math.round(d)) < 1e-6) return n;
  }
}

// An eigenvector is orthogonal to two independent rows of M - λI. All
// rows vanish for the antipodal map, where any pole will do.
function pole(M, lambda) {
  const [p, q, r] = rows(minus(M, times(lambda, I3)));
  const [v] = [cross(p, q), cross(q, r), cross(r, p)].sort((a, b) => dot(b, b) - dot(a, a));
  if (dot(v, v) < 1e-24) return ORIGIN;
  return v[2] < 0 ? times(-1, v) : v;
}

// The linear part of a flat reflection turns the plane by twice the angle
// of its axis. A slide has parallel axes. Take the one through the origin.
function flatAxis([a, , x, c, , y], flip) {
  const angle = flip ? Math.atan2(c, a) / 2 : Math.atan2(y, x);
  const u = Math.cos(angle);
  const v = Math.sin(angle);
  return { axis: [-v, u, (x * v - y * u) / 2], length: Math.abs(x * u + y * v) };
}

export function describeIso(G, M) {
  const flip = G.hand(M) < 0;
  const fixed = pole(M, flip ? -1 : 1);
  // The trace gives the cosine of a turn, or the hyperbolic cosine of a step.
  const cosine = (M[0] + M[4] + M[8] + (flip ? 1 : -1)) / 2;
  // Only on a sphere can a motion that flips also turn.
  if (cosine < 1 - 1e-7 && (G.curvature > 0 || !flip)) {
    const center = G.norm(fixed);
    const angle = (M[3] < M[1] ? -1 : 1) * Math.acos(Math.max(-1, cosine));
    const n = orderOf(angle);
    return flip
      ? { type: 'roto', flip, center, angle, order: n % 2 ? 2 * n : n, axis: center }
      : { type: 'turn', flip, center, angle, order: n };
  }
  const still = cosine < 1 + 1e-7;
  if (G.curvature && still && !flip) return { type: 'limit', flip, at: unit(fixed, fixed[2]) };
  const { axis, length } = G.curvature
    ? { axis: G.dual(G.norm(fixed)), length: still ? 0 : Math.acosh(cosine) }
    : flatAxis(M, flip);
  if (length < 1e-7) return { type: 'mirror', flip, order: 2, axis };
  return { type: flip ? 'glide' : 'slide', flip, axis, length };
}

export const fixes = (M, point) => near(apply(M, point), point);

// A motion keeps a place that it fixes, or one on its axis. An axis is named
// only by the kinds of place that belong to one.
const hosts = {
  mirror: ['corner', 'mirror'],
  roto: ['cross'],
  glide: ['cross'],
  slide: ['port', 'round', 'funnel'],
};
export function keeps({ matrix, what: { type, axis } }, { kind, point }) {
  if (hosts[type] && !hosts[type].includes(kind)) return false;
  // Ask a mirror itself. Its axis loses precision when it is far away.
  return axis && type !== 'mirror' ? Math.abs(dot(axis, point)) < 1e-5 : fixes(matrix, point);
}

// Stand on the axis where it is nearest to the center of the cell, and look along it.
// Every parallel to the axis of a flat slide is another axis.
export function axisFrame({ G, center }, { matrix, what: { type, axis, flip } }) {
  if (type === 'mirror') return G.frame(G.mix(center, apply(matrix, center), 0.5), center, -TAU / 4);
  const across = times(-dot(axis, center), G.dual(axis));
  const foot = G.curvature || flip ? G.norm(sum(center, across)) : center;
  return G.frame(foot, apply(matrix, foot));
}
