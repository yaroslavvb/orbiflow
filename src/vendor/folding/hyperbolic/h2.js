// h2.js — the hyperbolic plane as the upper sheet of the hyperboloid x² + y² − w² = −1 in R^{2,1}. Pure: no DOM.
//
//   a point       p = [x, y, w] with w = sqrt(1 + x² + y²)
//   the form      form(u, v) = u0 v0 + u1 v1 − u2 v2;  cosh dist(p, q) = −form(p, q)
//   a geodesic    { x : form(x, n) = 0 } for a unit spacelike n (form(n, n) = 1); form(x, n) = sinh(signed distance)
//   an isometry   a 3 x 3 matrix that keeps the form and the sheet, row-major in an array of 9
//
// Two charts of the same point: the Poincaré disc p -> (x, y) / (1 + w), which is conformal (what the page draws), and
// the Klein disc p -> (x, y) / w, in which geodesics are straight lines and a bisector is a half-plane (what the
// clipping uses).

export const form = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
export const ORIGIN = Object.freeze([0, 0, 1]);

/** p put back on the sheet (it drifts by rounding after many products). */
export function onSheet(p, out = [0, 0, 0]) {
  const q = -(p[0] * p[0] + p[1] * p[1] - p[2] * p[2]);
  const k = (p[2] < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  out[0] = p[0] * k; out[1] = p[1] * k; out[2] = p[2] * k;
  return out;
}
/** A spacelike vector made unit: form(n, n) = 1. */
export function unit(n, out = [0, 0, 0]) {
  const q = n[0] * n[0] + n[1] * n[1] - n[2] * n[2], k = 1 / Math.sqrt(q > 1e-300 ? q : 1e-300);
  out[0] = n[0] * k; out[1] = n[1] * k; out[2] = n[2] * k;
  return out;
}
export function fromDisc(x, y, out = [0, 0, 0]) {
  const s = x * x + y * y, f = 2 / (1 - s);
  out[0] = f * x; out[1] = f * y; out[2] = (1 + s) / (1 - s);
  return out;
}
export function toDisc(p, out = [0, 0]) { const k = 1 / (1 + p[2]); out[0] = p[0] * k; out[1] = p[1] * k; return out; }
export function fromKlein(x, y, out = [0, 0, 0]) {
  const w = 1 / Math.sqrt(Math.max(1e-300, 1 - x * x - y * y));
  out[0] = x * w; out[1] = y * w; out[2] = w;
  return out;
}
export function toKlein(p, out = [0, 0]) { out[0] = p[0] / p[2]; out[1] = p[1] / p[2]; return out; }
export function dist(p, q) { const c = -form(p, q); return c > 1 ? Math.acosh(c) : 0; }

// ---- isometries ---------------------------------------------------------------------------------------------------
export function ident() { return [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
export function mul(A, B, out = new Array(9)) {
  const a0 = A[0], a1 = A[1], a2 = A[2], a3 = A[3], a4 = A[4], a5 = A[5], a6 = A[6], a7 = A[7], a8 = A[8];
  const b0 = B[0], b1 = B[1], b2 = B[2], b3 = B[3], b4 = B[4], b5 = B[5], b6 = B[6], b7 = B[7], b8 = B[8];
  out[0] = a0 * b0 + a1 * b3 + a2 * b6; out[1] = a0 * b1 + a1 * b4 + a2 * b7; out[2] = a0 * b2 + a1 * b5 + a2 * b8;
  out[3] = a3 * b0 + a4 * b3 + a5 * b6; out[4] = a3 * b1 + a4 * b4 + a5 * b7; out[5] = a3 * b2 + a4 * b5 + a5 * b8;
  out[6] = a6 * b0 + a7 * b3 + a8 * b6; out[7] = a6 * b1 + a7 * b4 + a8 * b7; out[8] = a6 * b2 + a7 * b5 + a8 * b8;
  return out;
}
export function apply(A, p, out = [0, 0, 0]) {
  const x = p[0], y = p[1], w = p[2];
  out[0] = A[0] * x + A[1] * y + A[2] * w; out[1] = A[3] * x + A[4] * y + A[5] * w; out[2] = A[6] * x + A[7] * y + A[8] * w;
  return out;
}
/** The inverse of an isometry: J Aᵀ J with J = diag(1, 1, −1). */
export function inv(A, out = new Array(9)) {
  const a1 = A[1], a2 = A[2], a3 = A[3], a5 = A[5], a6 = A[6], a7 = A[7];
  out[0] = A[0]; out[1] = a3; out[2] = -a6;
  out[3] = a1; out[4] = A[4]; out[5] = -a7;
  out[6] = -a2; out[7] = -a5; out[8] = A[8];
  return out;
}
export function det(A) {
  return A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
}
export function matEquals(A, B, eps = 1e-8) {
  let scale = 1;
  for (let i = 0; i < 9; i++) scale = Math.max(scale, Math.abs(A[i]));
  for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > eps * scale) return false;
  return true;
}
/** The reflection in the geodesic with unit normal n: v -> v − 2 form(v, n) n. */
export function reflection(n) {
  const a = n[0], b = n[1], c = n[2];
  return [1 - 2 * a * a, -2 * a * b, 2 * a * c, -2 * b * a, 1 - 2 * b * b, 2 * b * c, -2 * c * a, -2 * c * b, 1 + 2 * c * c];
}
/** The rotation about the origin [0, 0, 1], counter-clockwise by `angle`. */
export function rotation(angle) { const c = Math.cos(angle), s = Math.sin(angle); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
/** The translation along the geodesic from the origin to p that takes the origin to p. */
export function boost(p) {
  const x = p[0], y = p[1], w = p[2], k = 1 / (1 + w);
  return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, w];
}
export function rotationAbout(p, angle) { const T = boost(p); return mul(mul(T, rotation(angle)), inv(T)); }
/**
 * The translation by the distance d along the geodesic through the point a in the unit direction u (form(u, u) = 1,
 * form(a, u) = 0), n being that geodesic's unit normal: a -> cosh d a + sinh d u, u -> sinh d a + cosh d u, n -> n.
 */
export function translationAlong(a, u, n, d) {
  const ch = Math.cosh(d), sh = Math.sinh(d), M = new Array(9);
  const A = [ch * a[0] + sh * u[0], ch * a[1] + sh * u[1], ch * a[2] + sh * u[2]];
  const U = [sh * a[0] + ch * u[0], sh * a[1] + ch * u[1], sh * a[2] + ch * u[2]];
  const ja = [a[0], a[1], -a[2]], ju = [u[0], u[1], -u[2]], jn = [n[0], n[1], -n[2]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[3 * i + j] = -A[i] * ja[j] + U[i] * ju[j] + n[i] * jn[j];
  return M;
}
/** The unit normal of the geodesic through p and q, pointing to the LEFT of the way from p to q. */
export function lineThrough(p, q) {
  return unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], -(p[0] * q[1] - p[1] * q[0])]);
}
/** The point where the geodesics with normals n and m cross (they must cross). */
export function meet(n, m) {
  return onSheet([n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], -(n[0] * m[1] - n[1] * m[0])]);
}
/** The point of the geodesic with unit normal n nearest to p. */
export function footOn(n, p) { const s = form(p, n); return onSheet([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]); }
/** The point at the distance d from the point q of that geodesic, along the line at right angles to it: on the side n points to, on the other for d < 0. */
export function offLine(q, n, d) { const ch = Math.cosh(d), sh = Math.sinh(d); return onSheet([ch * q[0] + sh * n[0], ch * q[1] + sh * n[1], ch * q[2] + sh * n[2]]); }

function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
/** A vector v with (A − lambda I) v = 0 for a matrix whose A − lambda I has rank 2 (the largest of the rows' cross products). */
function kernel(A, lambda) {
  const r0 = [A[0] - lambda, A[1], A[2]], r1 = [A[3], A[4] - lambda, A[5]], r2 = [A[6], A[7], A[8] - lambda];
  let best = null, bl = -1;
  for (const c of [cross(r0, r1), cross(r1, r2), cross(r2, r0)]) {
    const l = c[0] * c[0] + c[1] * c[1] + c[2] * c[2];
    if (l > bl) { bl = l; best = c; }
  }
  return best;
}

/** The slide along the geodesic with unit normal `normal` that takes it to itself as g does: { kind, normal, base, dir, length }. */
function slideOf(kind, normal, g) {
  const base = footOn(normal, ORIGIN), gb = apply(g, base);
  const ch = Math.max(1, -form(base, gb)), length = Math.acosh(ch), sh = Math.sqrt(ch * ch - 1) || 1;
  const dir = [(gb[0] - ch * base[0]) / sh, (gb[1] - ch * base[1]) / sh, (gb[2] - ch * base[2]) / sh];
  return { kind, normal, base, dir, length };
}
/**
 * What kind of isometry g is, with what a motion from the identity to g needs:
 *   { kind: 'identity' }
 *   { kind: 'rotation', centre, angle }                 angle in (−π, π]: g = rotationAbout(centre, angle)
 *   { kind: 'translation', normal, base, dir, length }  g = translationAlong(base, dir, normal, length), length > 0
 *   { kind: 'reflection', normal }                      g = reflection(normal)
 *   { kind: 'glide', normal, base, dir, length }        g = reflection(normal) ∘ translationAlong(base, dir, normal, length)
 * (A parabolic isometry, which no compact orbifold has, is reported as a translation of length 0 about a far axis:
 * motionOf knows it.)
 */
export function classify(g, eps = 1e-9) {
  const d = det(g), tr = g[0] + g[4] + g[8];
  if (d > 0) {
    if (Math.abs(tr - 3) < eps && matEquals(g, ident(), 1e-9)) return { kind: 'identity' };
    const v = kernel(g, 1), q = form(v, v);
    if (q < 0) {
      const centre = onSheet(v), T = boost(centre), h = mul(mul(inv(T), g), T);
      return { kind: 'rotation', centre, angle: Math.atan2(h[3], h[0]) };
    }
    return slideOf('translation', unit(v), g);
  }
  const normal = unit(kernel(g, -1));
  const t = mul(reflection(normal), g);                      // what is left along the axis
  if (matEquals(t, ident(), 1e-8)) return { kind: 'reflection', normal };
  return slideOf('glide', normal, t);
}
/** Is the motion g (orientation kept) parabolic: one fixed point, on the rim. Its trace is 3, and it is not the identity. */
const parabolic = (g) => det(g) > 0 && Math.abs(g[0] + g[4] + g[8] - 3) < 1e-9 && !matEquals(g, ident(), 1e-9);
/** An edge's motion: classify's, or { kind: 'parabolic', A, A2 } (g = I + A, A2 = A²). */
export function motionOf(g) {
  if (!parabolic(g)) return classify(g);
  const A = g.slice();
  A[0] -= 1; A[4] -= 1; A[8] -= 1;
  return { kind: 'parabolic', A, A2: mul(A, A) };
}

/** The hyperbolic area of a geodesic polygon with the interior angles given: (k − 2) π − their sum. */
export function polygonArea(angles) { return (angles.length - 2) * Math.PI - angles.reduce((s, a) => s + a, 0); }
/** The interior angle at q of the path p -> q -> r (0 .. π). */
export function angleAt(p, q, r) {
  const cp = -form(q, p), cr = -form(q, r);
  // unit tangents at q toward p and r
  const a = [p[0] - cp * q[0], p[1] - cp * q[1], p[2] - cp * q[2]], b = [r[0] - cr * q[0], r[1] - cr * q[1], r[2] - cr * q[2]];
  const c = form(a, b) / Math.sqrt(Math.max(1e-300, form(a, a) * form(b, b)));
  return Math.acos(Math.max(-1, Math.min(1, c)));
}
