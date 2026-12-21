// Point columns and row-major transforms. A single projective convention
// covers z=1, the unit sphere and the upper sheet of the unit hyperboloid.
export const ORIGIN = [0, 0, 1],
  I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
export const cross = ([a, b, c], [u, v, w]) => [b * w - c * v, c * u - a * w, a * v - b * u];
export const det = (m) => dot(m, cross(m.slice(3, 6), m.slice(6)));
// In SO⁺(2,1) and its reflected copy this minor is det(M) times
// the positive time component. The full determinant loses precision
// on distant faces of very thin collars.
export const handedness = (kind, m) => Math.sign(kind === 'H' ? m[0] * m[4] - m[1] * m[3] : det(m));
export const matDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
export const apply = (m, [x, y, z]) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];
export const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export function mul(a, b) {
  const [u, v, w] = [a.slice(0, 3), a.slice(3, 6), a.slice(6)];
  const t = transpose(b);
  return [...apply(t, u), ...apply(t, v), ...apply(t, w)];
}
export const compose = (...matrices) => matrices.reduce(mul);
export function inv(m) {
  const a = m.slice(0, 3),
    b = m.slice(3, 6),
    c = m.slice(6);
  const d = dot(a, cross(b, c));
  return transpose([...cross(b, c), ...cross(c, a), ...cross(a, b)]).map((x) => x / d);
}
export function invIso(kind, m) {
  if (kind === 'E')
    return [m[0], m[3], -m[0] * m[2] - m[3] * m[5], m[1], m[4], -m[1] * m[2] - m[4] * m[5], 0, 0, 1];
  const k = kind === 'H' ? -1 : 1;
  return [m[0], m[3], k * m[6], m[1], m[4], k * m[7], k * m[2], k * m[5], m[8]];
}
export function rotation(angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}
export function horo(t) {
  const h = (t * t) / 2;
  return [1, t, t, -t, 1 - h, -h, t, h, 1 + h];
}

export function geometry(kind) {
  const k = { S: 1, H: -1, E: 0 }[kind];
  const form = (a, b) => a[0] * b[0] + a[1] * b[1] + k * a[2] * b[2];
  const sine = k === 1 ? Math.sin : k === -1 ? Math.sinh : (x) => x;
  const cosine = k === 1 ? Math.cos : k === -1 ? Math.cosh : () => 1;
  function norm(p) {
    const length = k ? Math.sqrt(Math.abs(form(p, p))) : p[2];
    return p.map((x) => x / length);
  }
  function polar(distance, angle) {
    const r = sine(distance);
    return [r * Math.cos(angle), r * Math.sin(angle), cosine(distance)];
  }
  function dist(p, q) {
    const v = p.map((x, i) => x - q[i]);
    const chord = Math.sqrt(Math.max(0, form(v, v)));
    if (k === 1) return 2 * Math.atan2(chord, Math.hypot(...p.map((x, i) => x + q[i])));
    return k === -1 ? 2 * Math.asinh(chord / 2) : chord;
  }
  // Move the north pole to p without adding any rotation there.
  function lift([x, y, z]) {
    if (k === 1 && z < -0.9999999) {
      const a = Math.atan2(y, x),
        r = Math.hypot(x, y);
      return compose(rotation(a), [z, 0, r, 0, 1, 0, -r, 0, z], rotation(-a));
    }
    const c = -k / (1 + z);
    return [1 + c * x * x, c * x * y, x, c * x * y, 1 + c * y * y, y, -k * x, -k * y, z];
  }
  const back = (m) => invIso(kind, m);
  function translate(p, q) {
    const A = lift(p),
      B = back(A);
    return compose(A, lift(apply(B, q)), B);
  }
  function frame(p, toward) {
    const A = lift(p),
      [x, y] = apply(back(A), toward);
    return mul(A, rotation(Math.atan2(y, x)));
  }
  function rotate(p, a) {
    const A = lift(p);
    return compose(A, rotation(a), back(A));
  }
  function mix(a, b, t) {
    const d = dist(a, b);
    if (!d) return a.slice();
    if (k === 1 && Math.PI - d < 1e-7) return apply(frame(a, b), polar(t * d, 0));
    const x = sine((1 - t) * d) / sine(d),
      y = sine(t * d) / sine(d);
    return a.map((v, i) => v * x + b[i] * y);
  }
  function fix(m) {
    // Recover the orientation in the tangent plane to remove accumulated
    // numeric drift while preserving the side of a reflected camera.
    const A = lift(norm([m[2], m[5], m[8]]));
    const [x, y] = apply(back(A), [m[0], m[3], m[6]]);
    const orientation = handedness(kind, m);
    return compose(A, rotation(Math.atan2(y, x)), [1, 0, 0, 0, orientation, 0, 0, 0, 1]);
  }
  return { kind, sgn: k, origin: ORIGIN, form, norm, dist, polar, translate, frame, rotate, mix, fix, lift };
}
