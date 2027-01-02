// gl-math.js — Shared tiny zero-dep helpers: small numbers (mod, lerp, clamp, an angle's whole turns, the smooth step), 3-vectors, 3x3
// matrices and sRGB/hex colors.

/** Row-major 3x3 identity matrix. */
export const I3 = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/** Write row-major 3x3 matrix `M` in column-major order into `out` and return `out`. */
export function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

/** Determinant of a row-major 3x3 matrix `M`. */
export function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

/** Convert a single sRGB channel in [0, 1] to linear light. */
export function srgbChanToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** And back. */
export const linChanToSrgb = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);

/** A stored color, [r, g, b] in [0, 1], in OKLab: how light it is to the eye, and its hue as a way out of gray and how far it goes that way. */
export function labOf(rgb) {
  const [r, g, b] = rgb.map(srgbChanToLin), [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** And back, cut off at what a screen has (field-look.js, fromLab). */
export function rgbOfLab([L, a, b]) {
  const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => linChanToSrgb(Math.min(1, Math.max(0, v))));
}

/** The light a shutter averages, of a stored value in [0, 1]: gl-utils.js, SHUTTER_LIGHT_GLSL. */
export const lightIn = (c) => { const x = Math.max(c, 0); return x * (x * (0.305306011 * x + 0.682171111) + 0.012522878); };
/** And the stored value of such a light: lightIn's own inverse. */
export function lightOut(l) {
  const y = Math.max(l, 0);
  let x = (Math.sqrt(0.00015682247 + 2.728684444 * y) - 0.012522878) / 1.364342222;
  for (let i = 0; i < 2; i++) x -= (lightIn(x) - y) / (x * (0.915918033 * x + 1.364342222) + 0.012522878);
  return x;
}

/** Convert an sRGB `[r, g, b]` triple in [0, 1] to linear light. */
export function rgbToLin(rgb) {
  return [srgbChanToLin(rgb[0]), srgbChanToLin(rgb[1]), srgbChanToLin(rgb[2])];
}

/** Parse a `#rrggbb` hex color string into normalized `[r, g, b]` in [0, 1], or `fallback` if invalid. */
export function safeHexRgb(hex, fallback) {
  if (typeof hex !== 'string' || hex.length < 7 || hex[0] !== '#') return fallback;
  const n = parseInt(hex.slice(1, 7), 16);
  if (!Number.isFinite(n)) return fallback;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Parse a `#rrggbb` hex color string into normalized `[r, g, b]` in [0, 1]. */
export function parseHexRgb(hex) {
  return safeHexRgb(hex, [0.5, 0.5, 0.5]);
}
/** Feature `f`'s colour, where the colours begin again after the last. */
export const colorAt = (colors, f) => colors[f % Math.max(1, colors.length)] || '#0072B2';

/** `x` less the whole times `n` goes into it: from 0 up to n. */
export const mod = (x, n) => ((x % n) + n) % n;
/** The number a part `t` of the way from `a` to `b`. */
export const lerp = (a, b, t) => a + (b - a) * t;
/** `x`, held between `lo` and `hi`. */
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** `u`, held between 0 and 1. */
export const clamp01 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u);

/** The angle `a` less its whole turns, so that half a turn either way is the most. */
export const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** The same by rounding: one within half a turn stays as it is to the last bit, where its sine and cosine may move it by a hair. */
export const wrapTurn = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** 0 up to u = 0, 1 from u = 1 on, and smoothly from the one to the other between them. */
export const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** The same from `a` to `b`, as GLSL has it. */
export const smoothstep = (a, b, x) => smooth((x - a) / (b - a));

/** Multiply two row-major 3x3 matrices `A * B` into `out` and return `out`. */
export function mul3(A, B, out = new Array(9)) {
  const a0 = A[0], a1 = A[1], a2 = A[2], a3 = A[3], a4 = A[4], a5 = A[5], a6 = A[6], a7 = A[7], a8 = A[8];
  const b0 = B[0], b1 = B[1], b2 = B[2], b3 = B[3], b4 = B[4], b5 = B[5], b6 = B[6], b7 = B[7], b8 = B[8];
  out[0] = a0 * b0 + a1 * b3 + a2 * b6; out[1] = a0 * b1 + a1 * b4 + a2 * b7; out[2] = a0 * b2 + a1 * b5 + a2 * b8;
  out[3] = a3 * b0 + a4 * b3 + a5 * b6; out[4] = a3 * b1 + a4 * b4 + a5 * b7; out[5] = a3 * b2 + a4 * b5 + a5 * b8;
  out[6] = a6 * b0 + a7 * b3 + a8 * b6; out[7] = a6 * b1 + a7 * b4 + a8 * b7; out[8] = a6 * b2 + a7 * b5 + a8 * b8;
  return out;
}

/** Compute inverse of row-major 3x3 matrix `M` into `out` and return `out`. */
export function inv3(M, out = new Array(9)) {
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  const c0 = m4 * m8 - m5 * m7, c3 = m5 * m6 - m3 * m8, c6 = m3 * m7 - m4 * m6;
  const invD = 1 / ((m0 * c0 + m1 * c3 + m2 * c6) || 1);
  out[0] = c0 * invD; out[1] = (m2 * m7 - m1 * m8) * invD; out[2] = (m1 * m5 - m2 * m4) * invD;
  out[3] = c3 * invD; out[4] = (m0 * m8 - m2 * m6) * invD; out[5] = (m2 * m3 - m0 * m5) * invD;
  out[6] = c6 * invD; out[7] = (m1 * m6 - m0 * m7) * invD; out[8] = (m0 * m4 - m1 * m3) * invD;
  return out;
}

/** Whether two 3x3 matrices are the same to the last bit (no matrix is the same as none). */
export const sameMat9 = (a, b) => !!(a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5] && a[6] === b[6] && a[7] === b[7] && a[8] === b[8]);

/** Maximum elementwise absolute difference between two 3x3 matrices `A` and `B`. */
export function maxAbsDiff3(A, B) {
  let m = 0;
  for (let i = 0; i < 9; i++) {
    const d = Math.abs(A[i] - B[i]);
    if (d > m) m = d;
  }
  return m;
}

// The 3-vectors and turns. Each was written out in two files or more; these are those bodies, operation for operation, so
// they give the same bits (test/gl-math.test.js holds the copies that dot3, cross3, norm3, apply3, transpose3 and rodrigues replaced).

/** The sum of two 3-vectors, as a new array. */
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The difference `a` - `b` of two 3-vectors, as a new array. */
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The 3-vector `a`, `s` times as long, as a new array. */
export const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/** `ka` times `a` and `kb` times `b`, added (3-vectors), as a new array. */
export const combine3 = (ka, a, kb, b) => [ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]];

/** The length of a 3-vector. */
export const len3 = (a) => Math.hypot(a[0], a[1], a[2]);

/** The dot product of two 3-vectors. */
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The cross product `a` x `b` of two 3-vectors, as a new array. */
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The part `t` of the way from `a` to `b` (3-vectors, or colours), as a new array. */
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The 3-vector `v` made of length 1, as a new array (one of length 0 stays as it is). */
export const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** The row-major 3x3 matrix `M` applied to the 3-vector `q`: `M q`, as a new array. */
export const apply3 = (M, q) => [
  M[0] * q[0] + M[1] * q[1] + M[2] * q[2],
  M[3] * q[0] + M[4] * q[1] + M[5] * q[2],
  M[6] * q[0] + M[7] * q[1] + M[8] * q[2],
];

/** The transpose of the row-major 3x3 matrix `M` (of a rotation, its inverse), as a new array. */
export const transpose3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];

/** The four numbers of the turn whose matrix has the rows r, u, e, up to a sign and what rounding leaves of their length. */
export function quatOfRows(r, u, e) {
  const m00 = r[0], m01 = r[1], m02 = r[2], m10 = u[0], m11 = u[1], m12 = u[2], m20 = e[0], m21 = e[1], m22 = e[2], tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  return [x, y, z, w];
}

/** Inverse of a row-major 3x3 isometry of geometry `kind`: `'H'` (Lorentz O(2,1)), `'S'` (orthogonal), or `'E'` (2D affine). */
export function invIso(kind, M) {
  if (kind === 'H') return [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
  if (kind === 'S') return transpose3(M);
  const a = M[0], b = M[1], x = M[2], c = M[3], d = M[4], y = M[5], k = 1 / ((a * d - b * c) || 1);
  return [d * k, -b * k, -(d * x - b * y) * k, -c * k, a * k, -(a * y - c * x) * k, 0, 0, 1];
}

/** The angle of the turn between two rotations (row-major 3x3), two views of a globe, in [0, pi]. */
export function turnAngle(A, B) {
  const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] + A[7] * B[7] + A[8] * B[8];
  return Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
}

/** The rotation by |w| radians about the axis w (Rodrigues: exp([w]x)), as a new row-major 3x3 array; the identity when |w| is not above 1e-12. */
export function rodrigues(wx, wy, wz) {
  const th = Math.hypot(wx, wy, wz);
  return th > 1e-12 ? axisTurn(wx / th, wy / th, wz / th, th) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

/** The rotation by th radians about the unit axis k, as a new row-major 3x3 array. */
export function axisTurn(kx, ky, kz, th) {
  const c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  return [
    c + kx * kx * t, kx * ky * t - kz * s, kx * kz * t + ky * s,
    ky * kx * t + kz * s, c + ky * ky * t, ky * kz * t - kx * s,
    kz * kx * t - ky * s, kz * ky * t + kx * s, c + kz * kz * t,
  ];
}
