// _ball-truth.js — what a pixel of Riemann's sphere truly shows, to 190 decimal places, in whole numbers of JavaScript: the truth that src/ball-near.js and the painters' own texts are held to
// (test/ball-near.test.js, test/ball-painters.test.js). It begins with the very doubles that the page has: the ball's turn, its middle on the screen, its radius.

const P = 640n, ONE = 1n << P, bits = new DataView(new ArrayBuffer(8));
/** A double, to its last digit. */
export function big(x) {
  if (typeof x === 'bigint') return x;
  if (x === 0) return 0n;
  bits.setFloat64(0, x);
  const hi = bits.getUint32(0), lo = bits.getUint32(4), e = (hi >>> 20) & 0x7ff, m = (BigInt((hi & 0xfffff) | (e ? 0x100000 : 0)) << 32n) | BigInt(lo), sh = P + BigInt((e || 1) - 1075), v = sh >= 0n ? m << sh : m >> -sh;
  return hi >>> 31 ? -v : v;
}
export const mul = (a, b) => (a * b) >> P, div = (a, b) => (a << P) / b, sq = (a) => (a * a) >> P;
export function sqrt(a) {
  if (a <= 0n) return 0n;
  const n = a << P; let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
}
/** The nearest double. */
export function num(a) {
  const neg = a < 0n; if (neg) a = -a;
  if (a === 0n) return 0;
  const cut = Math.max(0, a.toString(2).length - 64), e = cut - Number(P), h = Math.trunc(e / 2), v = Number(a >> BigInt(cut)) * 2 ** h * 2 ** (e - h);
  return neg ? -v : v;
}
/** What is left of a over a whole number, from -1/2 to 1/2. */
export const rest = (a) => num(a - (((a + (ONE >> 1n)) >> P) << P));

/** The turn of the ball by four doubles: exact, and as the page has it, by rows. */
function turnOf(q) {
  const [x, y, z, w] = q.map(big), n = sq(x) + sq(y) + sq(z) + sq(w), d = (a) => div(a, n), two = (a, b) => 2n * mul(a, b);
  const B = [d(n - 2n * (sq(y) + sq(z))), d(two(x, y) - two(z, w)), d(two(x, z) + two(y, w)), d(two(x, y) + two(z, w)), d(n - 2n * (sq(x) + sq(z))), d(two(y, z) - two(x, w)), d(two(x, z) - two(y, w)), d(two(y, z) + two(x, w)), d(n - 2n * (sq(x) + sq(y)))];
  return { B, R: B.map(num) };
}
/** The plane's place under the pixel (x, y): { w: [re, im], up: how high it stands over the ball's edge }, or null beside the ball. */
export function placeBig(v, x, y) {
  const R = big(v.Rpx), ux = div(big(x) - big(v.cx), R), uy = div(big(v.cy) - big(y), R), z2 = ONE - sq(ux) - sq(uy);
  if (z2 <= 0n) return null;
  const pz = sqrt(z2), at = (i) => mul(v.turn.B[i], ux) + mul(v.turn.B[3 + i], uy) + mul(v.turn.B[6 + i], pz), qx = at(0), qy = at(1), qz = at(2), S = big(v.stereoR);
  // (by infinity its inverse, whose divisor is 2)
  if (qz < 0n) { const d = ONE - qz, ex = div(qx, d), ey = -div(qy, d), l = sq(ex) + sq(ey); return { w: [mul(S, div(ex, l)), mul(S, div(-ey, l))], up: num(pz) }; }
  const d = ONE + qz; return { w: [mul(S, div(qx, d)), mul(S, div(qy, d))], up: num(pz) };
}
/** How the plane goes under the pixel by one CSS px to the right and one up: [dw.x/dright, dw.x/dup, dw.y/dright, dw.y/dup]. */
export function stepsBig(v, x, y) {
  const h = ONE >> 40n, X = big(x), Y = big(y), a = placeBig(v, X, Y), r = placeBig(v, X + h, Y), u = placeBig(v, X, Y - h), by = (p, i) => num(p.w[i] - a.w[i]) * 2 ** 40;
  return a && r && u ? [by(r, 0), by(u, 0), by(r, 1), by(u, 1)] : null;
}
/** How far off, CSS px, a painter is that takes the pixel (x, y) for the place uv of the cell { e1, e2, inv } under the plane's pose V: { px, cell: how wide a cell is there }, or null beside the ball. */
export function offBy(v, V, cell, x, y, uv) {
  const p = placeBig(v, x, y), J = p && stepsBig(v, x, y);
  if (!J) return null;
  const m = V.map(big), i = cell.inv.map(big), X = mul(m[0], p.w[0]) + mul(m[1], p.w[1]) + m[2], Y = mul(m[3], p.w[0]) + mul(m[4], p.w[1]) + m[5];
  const d = [rest(big(uv[0]) - mul(i[0], X) - mul(i[1], Y)), rest(big(uv[1]) - mul(i[2], X) - mul(i[3], Y))], dx = d[0] * cell.e1[0] + d[1] * cell.e2[0], dy = d[0] * cell.e1[1] + d[1] * cell.e2[1];
  const det = V[0] * V[4] - V[1] * V[3], wx = (V[4] * dx - V[1] * dy) / det, wy = (-V[3] * dx + V[0] * dy) / det, j = J[0] * J[3] - J[1] * J[2], area = Math.abs(cell.e1[0] * cell.e2[1] - cell.e1[1] * cell.e2[0]);
  return { px: Math.hypot((J[3] * wx - J[1] * wy) / j, (-J[2] * wx + J[0] * wy) / j), cell: Math.sqrt(area / Math.abs(j)) };
}
/** Where on the picture the spot that a hand's turn had at the pixel (x, y) stands after the part t of it, exactly: { x, y }. turn: its axis, as long as its angle. */
export function spotBig(v, x, y, turn, t) {
  const R = big(v.Rpx), px = big(x) - big(v.cx), py = big(v.cy) - big(y), p = [px, py, sqrt(sq(R) - sq(px) - sq(py))], angle = Math.hypot(...turn) * t, k = turn.map((c) => (angle > 0 ? big((c / Math.hypot(...turn))) : 0n));
  // (sin and 1 - cos by their series, in big numbers)
  const a = big(angle), a2 = sq(a); let s = a, c = 0n, ts = a, tc = ONE;
  for (let i = 1n; ts !== 0n || tc !== 0n; i++) { tc = -mul(tc, a2) / ((2n * i - 1n) * (2n * i)); ts = -mul(ts, a2) / ((2n * i) * (2n * i + 1n)); c -= tc; s += ts; }
  const X = [mul(k[1], p[2]) - mul(k[2], p[1]), mul(k[2], p[0]) - mul(k[0], p[2]), mul(k[0], p[1]) - mul(k[1], p[0])], X2 = [mul(k[1], X[2]) - mul(k[2], X[1]), mul(k[2], X[0]) - mul(k[0], X[2])];
  return { x: num(big(x) + mul(s, X[0]) + mul(c, X2[0])), y: num(big(y) - mul(s, X[1]) - mul(c, X2[1])) };
}

/**
 * A picture of W by H at the zoom Z whose middle stands at the angle d from the plane's infinity: on its near side (side 1: between it and the ball's middle), on the far one (-1) or beside it (0). tilt: how far infinity
 * stands from the ball's middle, as an angle; about, spin: which way, and how the ball lies. It is a chart's geometry, as src/euclid-chart.js has one, with the exact turn beside it.
 */
export function standing({ W = 1705, H = 1082, Z = 1, d = 0.3, side = 1, tilt = 0.32, about = 0.6, spin = 0.4, stereoR = 2.1 }) {
  const half = 0.5 * (Math.PI - tilt), q0 = [-Math.sin(about) * Math.sin(half), Math.cos(about) * Math.sin(half), 0, Math.cos(half)], s = Math.sin(spin / 2), c = Math.cos(spin / 2);
  const turn = turnOf([q0[0] * c + q0[1] * s, q0[1] * c - q0[0] * s, q0[2] * c + q0[3] * s, q0[3] * c - q0[2] * s]), far = [-turn.R[2], -turn.R[5], -turn.R[8]], rho = Math.hypot(far[0], far[1]) || 1, n = [far[0] / rho, far[1] / rho];
  const inward = [-n[0] * far[2], -n[1] * far[2], rho], w = side === 0 ? [-n[1], n[0], 0] : inward.map((x) => x * side), p = far.map((x, i) => x * Math.cos(d) + w[i] * Math.sin(d)), RpxBase = 0.47 * Math.min(W, H), Rpx = RpxBase * Z;
  return { chart: 'riemann', chartId: 2, subtype: 'wallpaper', W, H, zoom: Z, stereoR, cellScale: 2.1 / stereoR, Rpx, RpxBase, cx: W / 2 - p[0] * Rpx, cy: H / 2 + p[1] * Rpx, riemannView: turn.R, turn };
}
/** The angle from infinity at which a cell of that area is `px` CSS px wide at the zoom Z, facing the eye; null where none is. */
export const angleFor = (area, stereoR, Z, px, RpxBase = 0.47 * 1082) => { const q = Math.sqrt((px * stereoR) / (2 * Math.sqrt(area) * RpxBase * Z)); return q < 1 ? 2 * Math.asin(q) : null; };
