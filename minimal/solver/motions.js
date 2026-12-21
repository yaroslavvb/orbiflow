import { I3, cross, handedness, dot, matDiff } from '../math.js';

const TAU = 2 * Math.PI;
const unit = (v, r = Math.hypot(...v)) => v.map((x) => x / r);
const trace = (M) => M[0] + M[4] + M[8];

// A rotation through 2πa/b has order b, even when a > 1.
function orderOf(angle) {
  for (let n = 1; n <= 1024; n++) {
    const d = (n * angle) / TAU;
    if (Math.abs(d - Math.round(d)) < 1e-6) return n;
  }
}

// Choose two independent rows of the null-space equation (M - λI)p = 0.
function pole(M, lambda) {
  const p = M.slice(0, 3),
    q = M.slice(3, 6),
    r = M.slice(6);
  p[0] -= lambda;
  q[1] -= lambda;
  r[2] -= lambda;
  const [v] = [cross(p, q), cross(q, r), cross(r, p)].sort((a, b) => dot(b, b) - dot(a, a));
  return v[2] < 0 ? v.map((x) => -x) : v;
}

function flatMotion(M, flip) {
  const [a, b, x, c, , y] = M;
  const angle = Math.atan2(c, a);
  if (flip) {
    const tangent = [Math.cos(angle / 2), Math.sin(angle / 2)];
    const d = x * tangent[0] + y * tangent[1];
    const dir = tangent.map((v) => v * d);
    const axis = { at: [(x - dir[0]) / 2, (y - dir[1]) / 2], dir: tangent };
    return Math.abs(d) < 1e-7
      ? { type: 'mirror', flip, axis }
      : { type: 'glide', flip, axis, dir, length: Math.abs(d) };
  }
  if (Math.abs(angle) < 1e-7) {
    const dir = [x, y],
      length = Math.hypot(x, y);
    return length < 1e-7
      ? { type: 'identity', flip }
      : { type: 'slide', flip, dir, length, axis: { at: [0, 0], dir: unit(dir) } };
  }
  const d = (1 - a) ** 2 - b * c;
  const centre = [((1 - a) * x + b * y) / d, (c * x + (1 - a) * y) / d, 1];
  return { type: 'turn', flip, angle, centre, order: orderOf(angle) };
}

export function describeIso(kind, M) {
  const flip = handedness(kind, M) < 0;
  if (kind === 'E') return flatMotion(M, flip);
  const c = (trace(M) + (flip ? 1 : -1)) / 2;
  if (kind === 'S') {
    if (flip && c > 1 - 1e-9) return { type: 'mirror', flip, axis: unit(pole(M, -1)) };
    if (flip && c < -1 + 1e-9)
      return { type: 'roto', flip, order: 2, angle: Math.PI, centre: [0, 0, 1], antipodal: true };
    if (!flip && c > 1 - 1e-9) return { type: 'identity', flip };
    const centre = unit(pole(M, flip ? -1 : 1));
    const sine = dot(centre, [M[7] - M[5], M[2] - M[6], M[3] - M[1]]) / 2;
    const angle = Math.atan2(sine, c),
      n = orderOf(angle);
    return { type: flip ? 'roto' : 'turn', flip, centre, angle, order: flip && n % 2 ? n * 2 : n };
  }
  const v = pole(M, flip ? -1 : 1);
  const axis = unit(v, Math.sqrt(Math.abs(v[0] ** 2 + v[1] ** 2 - v[2] ** 2)));
  if (flip && c < 1 + 1e-7) return { type: 'mirror', flip, axis };
  if (c > 1 + 1e-7) return { type: flip ? 'glide' : 'slide', flip, axis, length: Math.acosh(c) };
  if (c > 1 - 1e-7)
    return matDiff(I3, M) < 1e-7 ? { type: 'identity', flip } : { type: 'limit', flip, at: unit(v, v[2]) };
  const angle = (M[3] < M[1] ? -1 : 1) * Math.acos(Math.max(-1, c));
  return { type: 'turn', flip, angle, order: orderOf(angle), centre: axis };
}

export const reverse = (word) =>
  word
    .slice()
    .reverse()
    .map((i) => -i);
export function substitute(word, letters) {
  const out = [];
  for (const l of word) {
    const p = letters[Math.abs(l) - 1];
    for (const a of l < 0 ? reverse(p) : p) {
      if (out.at(-1) === -a) out.pop();
      else out.push(a);
    }
  }
  return out;
}
