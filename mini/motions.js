// Name an isometry by what it leaves in place.
//   turn          a center, with the angle and order around it
//   slide, glide  an axis, with the length of a step along it
//   mirror        an axis
//   roto          both, a glide around the equator of its center
//   limit         an ideal point, called at
// An axis is a covector, like the normal of a wall, and vanishes on its line.
import { ORIGIN, TAU, apply, dot, near, sum, times, unit } from './math.js';

// A rotation through 2πa/b has order b, even when a > 1.
function orderOf(angle) {
  for (let n = 1; n <= 1024; n++) {
    const d = (n * angle) / TAU;
    if (Math.abs(d - Math.round(d)) < 1e-6) return n;
  }
}

// The four numbers of a motion tell what stays, in all three spaces alike. Those of a turn of the sphere
// are a quaternion, with its axis and the cosine of half its angle. Elsewhere that axis is a center, an
// ideal point or a line. A motion that turns the space over has a line, and the sine of half its step.
export function describeIso(G, M) {
  const { curvature } = G;
  const flip = G.hand(M) < 0;
  const [p, q, r, s] = G.spinor(M);
  const [cosine, sine] = [p, r].map(Math.abs);
  const fixed = flip ? [-q, p, -s] : [-s, r, q];
  // Only on a sphere can a motion that flips also turn.
  if (flip ? curvature > 0 && sine > 2e-4 : cosine < 1 - 2e-8) {
    // The antipodal map has no axis of its own.
    const [x, y, z] = near(fixed, [0, 0, 0]) ? ORIGIN : fixed;
    const center = G.norm(z < 0 ? [-x, -y, -z] : [x, y, z]);
    const half = flip ? Math.asin(Math.min(1, sine)) : Math.acos(cosine);
    const angle = M[3] < M[1] ? -2 * half : 2 * half;
    const n = orderOf(angle);
    return flip
      ? { type: 'roto', flip, center, angle, order: n % 2 ? 2 * n : n, axis: center }
      : { type: 'turn', flip, center, angle, order: n };
  }
  if (curvature && !flip && cosine < 1 + 2e-8) return { type: 'limit', flip, at: unit(fixed, fixed[2]) };
  const size = Math.sqrt(Math.abs(G.form(fixed, fixed)));
  const axis = unit(flip ? fixed : G.dual(fixed), size);
  const step = flip ? sine : curvature ? Math.sqrt(cosine ** 2 - 1) : size;
  const length = 2 * (curvature ? Math.asinh(step) : step);
  if (length < 1e-7) return { type: 'mirror', flip, order: 2, axis };
  return { type: flip ? 'glide' : 'slide', flip, axis, length };
}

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
  return axis ? Math.abs(dot(axis, point)) < 1e-5 : near(apply(matrix, point), point);
}

// Stand on the axis where it is nearest to the center of the cell, and look along it.
// Every parallel to the axis of a flat slide is another axis.
export function axisFrame({ G, center }, { matrix, what: { type, axis, flip } }) {
  if (type === 'mirror') return G.frame(G.mix(center, apply(matrix, center), 0.5), center, -TAU / 4);
  const across = times(-dot(axis, center), G.dual(axis));
  const foot = G.curvature || flip ? G.norm(sum(center, across)) : center;
  return G.frame(foot, apply(matrix, foot));
}
