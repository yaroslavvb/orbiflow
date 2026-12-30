// hyp.js — the hyperbolic plane on the hyperboloid, and its motions as 3 x 3 matrices (flat, row-major).
//
//   <u, v> = u0 v0 + u1 v1 - u2 v2
//   point  p   <p, p> = -1, p[2] > 0
//   line   n   <n, n> = +1: the line { x : <x, n> = 0 }, walked so that n points to its LEFT
//   frame  F   a motion written as where it takes the standard frame (the origin (0, 0, 1) heading along +x):
//              its columns are (heading, left normal, position)
//
// Everything here is pure and has no state.

export const TAU = 2 * Math.PI;
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const ORIGIN = [0, 0, 1];

export const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
/** The vector orthogonal (for < , >) to both u and v. */
export const mcross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])];

export function unitPt(u) {
  const q = -mdot(u, u), k = (u[2] < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  return [u[0] * k, u[1] * k, u[2] * k];
}
export function unitLn(u) {
  const q = mdot(u, u), k = 1 / Math.sqrt(q > 1e-300 ? q : 1e-300);
  return [u[0] * k, u[1] * k, u[2] * k];
}
export const neg = (u) => [-u[0], -u[1], -u[2]];

// ---- matrices
export function mul(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}
/** Multiply 3x3 matrices A * B into out (alias-safe). Returns out. */
export function mulInto(out, A, B) {
  const a0 = A[0], a1 = A[1], a2 = A[2], a3 = A[3], a4 = A[4], a5 = A[5], a6 = A[6], a7 = A[7], a8 = A[8];
  const b0 = B[0], b1 = B[1], b2 = B[2], b3 = B[3], b4 = B[4], b5 = B[5], b6 = B[6], b7 = B[7], b8 = B[8];
  out[0] = a0 * b0 + a1 * b3 + a2 * b6; out[1] = a0 * b1 + a1 * b4 + a2 * b7; out[2] = a0 * b2 + a1 * b5 + a2 * b8;
  out[3] = a3 * b0 + a4 * b3 + a5 * b6; out[4] = a3 * b1 + a4 * b4 + a5 * b7; out[5] = a3 * b2 + a4 * b5 + a5 * b8;
  out[6] = a6 * b0 + a7 * b3 + a8 * b6; out[7] = a6 * b1 + a7 * b4 + a8 * b7; out[8] = a6 * b2 + a7 * b5 + a8 * b8;
  return out;
}
export const mulAll = (...Ms) => Ms.reduce((a, b) => mul(a, b));
export const apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** Apply 3x3 matrix M to 3-vector v into out (alias-safe). Returns out. */
export function applyInto(out, M, v) {
  const v0 = v[0], v1 = v[1], v2 = v[2];
  out[0] = M[0] * v0 + M[1] * v1 + M[2] * v2;
  out[1] = M[3] * v0 + M[4] * v1 + M[5] * v2;
  out[2] = M[6] * v0 + M[7] * v1 + M[8] * v2;
  return out;
}
/** The inverse of a motion of the hyperboloid: J M^T J. */
export const inv = (M) => [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
/** Invert hyperboloid motion M into out (alias-safe). Returns out. */
export function invInto(out, M) {
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  out[0] = m0; out[1] = m3; out[2] = -m6;
  out[3] = m1; out[4] = m4; out[5] = -m7;
  out[6] = -m2; out[7] = -m5; out[8] = m8;
  return out;
}
export const det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
/**
 * -1 for a motion that turns the plane over, 1 for any other. (Of one that leads twelve units off and more the determinant has no digit left, and not even its sign: a mirror 13.9 away was a turn about a cusp. What lies to the left across
 * the way that it comes from has to be to the left across the way that it goes: that is told by the same numbers to their last digits. So are all that lead a unit on, whatever the matrix is a multiple of: slider-hold.js has one of a
 * thousand million)
 */
export const flipOf = (M) => ((M[6] * M[6] + M[7] * M[7] > 0.5 * M[8] * M[8] ? (M[0] * M[7] - M[1] * M[6]) * M[5] + (M[4] * M[6] - M[3] * M[7]) * M[2] : det(M)) < 0 ? -1 : 1);

export const rot = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const ROT_PI = [-1, 0, 0, 0, -1, 0, 0, 0, 1];
/** The mirrors in the y axis and in the x axis: x the other way round, or y. */
export const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1], FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
/** The slide by d along the x axis. */
export const tx = (d) => { const c = Math.cosh(d), s = Math.sinh(d); return [c, 0, s, 0, 1, 0, s, 0, c]; };
/**
 * The slide by the arc length u along the HOROCYCLE through the origin that is tangent to the x axis there and has
 * its centre at the ideal point below, (0, -1, 1): the parabolic motion that keeps that ideal point. What tx is to a
 * line, this is to a horocycle. In these coordinates a point p has the level p[1] + p[2] (1 on the horocycle, more
 * outside it, e^h at the distance h outside) and stands at p[0] / (p[1] + p[2]) along it.
 */
export const horo = (u) => { const h = (u * u) / 2; return [1, u, u, -u, 1 - h, -h, u, h, 1 + h]; };
/** The slide by h along the y axis (up, for h > 0). */
export const ty = (h) => { const c = Math.cosh(h), s = Math.sinh(h); return [1, 0, 0, 0, c, s, 0, s, c]; };
/** The slide of the half-plane to the right by beta (w -> w + beta): the parabolic motion that keeps the ideal point (0, 1, 1). */
export function uhpTranslate(beta) {
  const h = 0.5 * beta * beta;
  return [1, -beta, beta, beta, 1 - h, h, beta, -h, 1 + h];
}
/** The mirror in the line with unit normal n. */
export function reflect(n) {
  const a = n[0], b = n[1], c = n[2];
  return [1 - 2 * a * a, -2 * a * b, 2 * a * c, -2 * b * a, 1 - 2 * b * b, 2 * b * c, -2 * c * a, -2 * c * b, 1 + 2 * c * c];
}

// ---- frames
export const posOf = (F) => [F[2], F[5], F[8]];
export const headOf = (F) => [F[0], F[3], F[6]];
export const leftOf = (F) => [F[1], F[4], F[7]];
/** The frame at the point p heading along the unit tangent t. */
export function frameAt(p, t) { const n = mcross(p, t); return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]]; }
/** The unit tangent at p toward q (q another point, not p). */
export function tangentToward(p, q) {
  const c = mdot(p, q), v = [q[0] + c * p[0], q[1] + c * p[1], q[2] + c * p[2]];
  return unitLn(v);
}
export const frameToward = (p, q) => frameAt(p, tangentToward(p, q));
/** The turn by the angle a about the point p (counter-clockwise). */
export function turnAbout(p, a) {
  // any frame at p will do
  const t = Math.abs(p[0]) + Math.abs(p[1]) < 1e-14 ? [1, 0, 0] : unitLn([p[2] * p[0], p[2] * p[1], p[0] * p[0] + p[1] * p[1]]);
  const F = frameAt(p, t);
  return mul(mul(F, rot(a)), inv(F));
}

// ---- measuring
/** The distance between two points (from the difference of the two, so that it is exact for near points too). */
export function dist(p, q) { const a = p[0] - q[0], b = p[1] - q[1], c = p[2] - q[2], m = a * a + b * b - c * c; return 2 * Math.asinh(Math.sqrt(m > 0 ? m : 0) / 2); }
/**
 * Whether the place (x, y) of the hyperboloid and the one that is so much farther on lie no farther apart than a way whose square is `near2` (a short one), to the last digits however far out they are: what is across the way out counts
 * as it is, and what is along it as a share of the height.
 */
export function isBesideH(x, y, dx, dy, near2) {
  const h2 = 1 + x * x + y * y, d2 = dx * dx + dy * dy, along = x * dx + y * dy;
  return d2 < near2 * h2 && d2 * h2 - along * along < near2 * h2;
}
/** The signed distance of the point p from the line n (positive on the side n points to). */
export const side = (p, n) => Math.asinh(mdot(p, n));
/** The foot of the perpendicular from p on the line n. */
export function footOn(p, n) { const s = mdot(p, n); return unitPt([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]); }
/**
 * The area of the triangle a b c, with its sign: positive when a, b, c come counter-clockwise.
 * tan(area / 2) = det[a b c] / (1 + cosh ab + cosh bc + cosh ca).
 */
export function triArea(a, b, c) {
  const d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return 2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a));
}
/** Three places whose third numbers come to more than this together are too far out for the plain product (windOf). */
const FAR_OUT = 3000;
/**
 * Which way round three places of a flat list run (x, y, z of the 0th, of the 1st, …): their determinant, twice the area of a small triangle with the sign that `triArea` has. The plain product is made of
 * terms as large as the three heights multiplied, each about e to the distance: of a triangle a thirtieth wide it has no digit left at a distance of 13. So far out the first place is taken for the middle: the
 * other two are told along the way to it and across, by v = height + the part along, whose terms do not cancel, and u = height − that part, which is (1 + across²) / v.
 */
export function windOf(P, i, j, k) {
  const a = 3 * i, b = 3 * j, c = 3 * k, x = P[a], y = P[a + 1], z = P[a + 2];
  if (z + P[b + 2] + P[c + 2] < FAR_OUT || !(x * x + y * y > 1)) {
    const x1 = P[b] - x, y1 = P[b + 1] - y, z1 = P[b + 2] - z, x2 = P[c] - x, y2 = P[c + 1] - y, z2 = P[c + 2] - z;
    return x * (y1 * z2 - z1 * y2) + y * (z1 * x2 - x1 * z2) + z * (x1 * y2 - y1 * x2);
  }
  const r = Math.sqrt(x * x + y * y), e = x / r, f = y / r, v = z + r;
  const v1 = (P[b + 2] + e * P[b] + f * P[b + 1]) / v, s1 = e * P[b + 1] - f * P[b], v2 = (P[c + 2] + e * P[c] + f * P[c + 1]) / v, s2 = e * P[c + 1] - f * P[c];
  return ((v1 - (1 + s1 * s1) / v1) * s2 - (v2 - (1 + s2 * s2) / v2) * s1) / 2;
}
/** The slide along the line from a to b that carries a to b (the identity if they are one point). */
export function slide(a, b) {
  const d = dist(a, b);
  if (!(d > 1e-12)) return I3.slice();
  return slideTwice(frameToward(a, b), d / 2, a, unitPt([a[0] + b[0], a[1] + b[1], a[2] + b[2]]));
}
/**
 * The slide along the line from p to q by twice their distance d (F: the frame at p that heads for q). It is the half turn
 * about q after the one about p, and a short one is made so: the direction of a step of 1e-9 cannot be had from the difference
 * of its two ends, and what F says of it is no motion. Until 24 Dec 2026 the whole picture hopped so, by 1 to 125 px, in the
 * last picture of a flick that ended far from where the page had opened: a coast runs out in steps of 1e-7 to 1e-12.
 */
function slideTwice(F, d, p, q) { return d < 1e-3 ? mul(halfTurn(q), halfTurn(p)) : mul(mul(F, tx(2 * d)), inv(F)); }
/**
 * One step of a drag that turns nothing. The finger went down at `anchor` and has come from a to b (points of the
 * picture). A drag is to be, all the way, ONE slide: the one that carries what was under the finger at the anchor to
 * where the finger is now. This step is the motion from the slide anchor -> a to the slide anchor -> b: the slide
 * a -> b, after a turn about a by the area of the triangle anchor, a, b. Slides alone, step after step, add up to a
 * turn by the area the finger goes round (a circle 100 px across near the middle of a disc 940 px wide: 34 degrees);
 * with the turns, a finger that comes back to where it was leaves the picture as it was.
 */
export function dragStep(anchor, a, b) {
  const T = slide(a, b), area = anchor ? triArea(anchor, a, b) : 0;
  return Math.abs(area) > 1e-15 ? mul(T, turnAbout(a, area)) : T;
}
/** The half turn about the point m: what is at x goes as far beyond m. */
export function halfTurn(m) {
  const a = m[0], b = m[1], c = m[2];
  return [-1 - 2 * a * a, -2 * a * b, 2 * a * c, -2 * a * b, -1 - 2 * b * b, 2 * b * c, -2 * a * c, -2 * b * c, -1 + 2 * c * c];
}
/**
 * How far home may be for the rule below: its middle stays within twice this of the middle of the disc (so mid
 * within this). Beyond, home is drawn along (its line to the middle is kept, its distance cut back). That far off
 * the rule is, to one part in a thousand, "slide along the horocycles about the point of the rim where home lies",
 * which a home a little nearer or farther gives just as well: rounds drawn out there leave under a degree, once
 * (the first of them), and nothing after. And the numbers stay exact: a slide through the middle that reaches 2 D
 * holds e^(2 D) in its matrix.
 */
export const HOME_LEASH = 4;
/**
 * A drag that CANNOT leave the picture turned, whatever the finger does and in however many strokes (his note, Tue
 * 1 Dec 2026, the second on it: "there's drift when I do drag in circles on poincare plane, make sure there's no
 * drift ... meaning the angle gets rotated over time"; dragStep above kept one stroke one slide, and still left the
 * picture turned after a stroke long enough to start afresh, after a round made of several strokes, and after a
 * round of the fingers too large for one swipe: 26 to 177 degrees a round on the state he sent).
 *
 * The rule: the picture is at every moment the HOME picture (the one the page opened on, or Centre gave) moved by a
 * slide THROUGH THE MIDDLE of the disc: z -> (z + g) / (1 + g* z) in the disc's own coordinate, with no turn in it.
 * There is one such slide for every place the picture can stand at (for every point of home that can be in the
 * middle), so how the picture is turned depends on where it is and on nothing else: not on the way it came there.
 *
 * What is kept of the slide is `mid`, the point half-way from the middle of the disc to where home's middle now is
 * (the origin: the picture is home). The slide is then (half turn about mid)(half turn about the origin), and for
 * the finger to carry what it holds from a to b, the new mid is the point half-way between b and a's image in the old
 * mid: the picture moves by (half turn about the new mid)(half turn about the old), a slide along the line through
 * the two by twice their distance.
 *
 * The price, which no rule without drift can avoid (a round of slides turns the picture by the area it encloses, so a
 * rule that turns nothing round every loop has to turn the picture somewhere on the way): far from home a drag ACROSS
 * the way to home turns what is under the finger as it goes, by tanh(D / 2) radians for each unit, D the distance to
 * home (at home nothing; 1 away, 11 degrees for 100 px of a disc 470 px in radius; far off, 24), and turns it back on
 * the way back. A drag toward home or away from it turns nothing.
 *
 * Returns { S: the motion of the picture, mid: the new mid, to: that one before the leash below; F, d: the line of that
 * slide, as the frame at the old mid that heads for the new one, and how far the new one is (F is null and d is 0 when
 * nothing moves) }.
 */
export function straightStep(mid, a, b) {
  const q = apply(halfTurn(mid), a);
  const next = unitPt([q[0] + b[0], q[1] + b[1], q[2] + b[2]]);
  const d = dist(mid, next);
  if (!(d > 1e-13) || !next.every(Number.isFinite)) return { S: I3.slice(), mid: mid.slice(), F: null, d: 0 };
  const F = frameToward(mid, next);
  return { S: slideTwice(F, d, mid, next), mid: leashed(next), to: next, F, d };
}
/** Home on its leash: the point itself, or the one HOME_LEASH, or `most`, from the middle on its line to the middle. */
export const leashed = (p, most = HOME_LEASH) => (p[2] > Math.cosh(most) ? pointOn(frameToward(ORIGIN, p), most) : p);
/**
 * A part of a step of the rule (what straightStep returned, with a line): mid goes `go` of the way d along that line,
 * and the picture slides along it by twice as far. The pictures on the way are pictures of the rule too (each is home
 * slid through the middle), so a move that needs no finger (the slide to a cut) is made as ONE slide along one line,
 * a part each frame, and still ends on the picture the rule has for that place.
 */
export function partStep(step, go) {
  if (!step.F || !(go > 0)) return { S: I3.slice(), mid: null, F: null, d: 0 };
  // (on a short way, a point between its two ends: slideTwice)
  const { F, d, to } = step, from = posOf(F), next = d < 1e-3 ? unitPt(from.map((x, i) => x + ((to[i] - x) * go) / d)) : pointOn(F, go);
  return { S: slideTwice(F, go, from, next), mid: leashed(next), to: next, F, d: go };
}
/** The slide through the middle that `mid` stands for: home's own picture to the picture now. */
export const homeSlide = (mid) => fromOrigin(apply(halfTurn(mid), ORIGIN));
/**
 * The turn in a motion M: M is a slide through the middle, after a turn by this angle about the middle (and the
 * same turn after another such slide). Zero for the picture of the rule above.
 */
export function turnOf(M) {
  const R = mul(toOrigin(unitPt([M[2], M[5], M[8]])), M);
  return Math.atan2(R[3], R[0]);
}
/**
 * The picture was moved by X, which was no step of the rule above (it was held back at a cusp). The turn about the
 * middle of the disc that makes it a slide of home through the middle again, and the mid it then has: { R, mid }.
 * (A turn about the middle keeps what is in the middle there.)
 */
export function straighten(mid, X) {
  const h = apply(halfTurn(mid), ORIGIN), R = rot(-turnOf(mul(X, fromOrigin(h)))), h2 = apply(R, apply(X, h));
  const next = unitPt([h2[0], h2[1], h2[2] + 1]);
  return { R, mid: leashed(next) };
}
/** The line through two points, walked from a to b. */
export const lineThrough = (a, b) => leftOf(frameToward(a, b));
/** Where two crossing lines meet. */
export const meet = (n1, n2) => unitPt(mcross(n1, n2));
/** The common perpendicular of two lines that do not meet, as a unit normal (its sign is arbitrary). */
export const commonPerp = (n1, n2) => unitLn(mcross(n1, n2));
/** The coordinate along a frame's own line of the point x on it. */
export function coordOn(F, x) { const Fi = inv(F), y = apply(Fi, x); return Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, y[0] / y[2]))); }
/** The point at the coordinate s on a frame's own line. */
export const pointOn = (F, s) => apply(F, [Math.sinh(s), 0, Math.cosh(s)]);
/** The slide by d along a frame's own line (`Fi`: the frame's inverse). */
export const slideOn = (F, Fi, d) => mul(F, mul(tx(d), Fi));
/** The foot of the perpendicular from the origin on the line n: what footOn(ORIGIN, n) gives, but for the sign of a zero. */
export const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);

// ---- horocycles: a null vector X (X[2] > 0) is an ideal point AND one horocycle round it, { x : -<x, X> = 1 }
/** How far the point p is outside the horocycle of X (negative inside). */
export const horoDist = (p, X) => Math.log(Math.max(1e-300, -mdot(p, X)));
/** Where the line from the point q to the ideal point of X meets the horocycle of X. */
export function horoFoot(q, X) { const Q = -mdot(q, X), k = 1 / Q, b = (1 - k * k) / 2; return [q[0] * k + b * X[0], q[1] * k + b * X[1], q[2] * k + b * X[2]]; }
/** Where the line between the ideal points of X and Y meets the horocycle of X. */
export function horoFootTo(X, Y) { const k = -1 / mdot(X, Y); return [X[0] / 2 + k * Y[0], X[1] / 2 + k * Y[1], X[2] / 2 + k * Y[2]]; }
/** The point of the line n nearest to the horocycle of X (the foot on n of the perpendicular from X's ideal point). */
export function horoNearOn(n, X) { const s = mdot(X, n), k = 1 / Math.abs(s); return [(X[0] - s * n[0]) * k, (X[1] - s * n[1]) * k, (X[2] - s * n[2]) * k]; }
/** The frame at the point a of X's horocycle that heads along the horocycle with the horoball on its right. */
export function horoFrame(a, X) { return frameAt(a, mcross(a, X)); }
/**
 * The slide round the ideal point of X: every horocycle about that point goes into itself, and the horocycle of X
 * moves the length s along itself, counter-clockwise as the disc is drawn (a turn about a point of the plane, turnAbout,
 * goes over into this as the point goes out to the rim). On a cusp's X as a picture lists it (its horocycle of
 * length 1), s = 1 is once round the cusp: a motion of the pattern onto itself.
 * It is exp(s N) with N p = <p, U> X - <p, X> U, where U is the unit vector across X in the plane z = 0; N cubed is
 * nothing, so the series ends after the square.
 */
export function slideRound(X, s) {
  const z = X[2], U = [X[1] / z, -X[0] / z, 0], JX = [X[0], X[1], -X[2]], h = (s * s) / 2, P = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) P[3 * i + j] += s * (X[i] * U[j] - U[i] * JX[j]) - h * X[i] * JX[j];
  return P;
}

// ---- the Poincare disc
export const toDisc = (p) => { const k = 1 / (1 + p[2]); return [p[0] * k, p[1] * k]; };
export function fromDisc(x, y) { const r2 = x * x + y * y, k = 1 / (1 - r2); return [2 * x * k, 2 * y * k, (1 + r2) * k]; }
/** The plane's point at the band's place (x, y): x along the x axis, and y = atan(sinh d), d how far above it (chart.js). */
export const bandPoint = (x, y) => { const k = 1 / Math.cos(y); return [Math.sinh(x) * k, Math.sin(y) * k, Math.cosh(x) * k]; };
/** The point u along the x axis and q off it, to the left. */
export const offAxis = (u, q) => [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)];
/** The motion that carries the point p to the origin, sliding along the line that joins them. */
export function toOrigin(p) {
  const x = p[0], y = p[1], z = p[2], k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
}
export const fromOrigin = (p) => inv(toOrigin(p));

export function matDiff(A, B) { let d = 0; for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(A[i] - B[i])); return d; }
/**
 * Bring a matrix that has drifted back onto the group: its columns (heading, left normal, position) are made
 * orthonormal for < , > again, the position first. An orientation-reversing motion stays one.
 */
export function tidy(M) {
  const p = unitPt([M[2], M[5], M[8]]);
  let t = [M[0], M[3], M[6]];
  const c = mdot(t, p);
  t = unitLn([t[0] + c * p[0], t[1] + c * p[1], t[2] + c * p[2]]);
  let n = mcross(p, t);
  if (flipOf(M) < 0) n = neg(n);
  return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]];
}
/**
 * Re-orthonormalize SO(2,1) from row 2 (ORIGIN image) without cosh^2 cancellation at high cusp altitudes. (Its hand by flipOf, for a view stands up to 13 units off in a cusp of the half-plane. By the determinant one that had gone
 * eleven units in was turned over now and then, and a finger that came back out of the cusp of ∞∞∞ had the pattern's mirror image under it, until Wed 30 Dec 2026)
 */
export function tidyHigh(M) {
  if (Math.abs(M[8]) <= 512) return tidy(M);
  const Mi = inv(M);
  const p = unitPt([Mi[2], Mi[5], Mi[8]]);
  const t = apply(toOrigin(p), [Mi[0], Mi[3], Mi[6]]);
  const R = rot(Math.atan2(t[1], t[0]));
  if (flipOf(Mi) < 0) { R[1] = -R[1]; R[4] = -R[4]; }
  return inv(mul(fromOrigin(p), R));
}
/** Zero-allocation tidy(M) written into out (alias-safe), the same bits as tidy(M): its sums are taken in tidy's
 *  order (unitPt's -mdot(p, p)). Returns out. */
export function tidyInto(out, M) {
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  const pq = -(m2 * m2 + m5 * m5 - m8 * m8);
  const pk = (m8 < 0 ? -1 : 1) / Math.sqrt(pq > 1e-300 ? pq : 1e-300);
  const p0 = m2 * pk, p1 = m5 * pk, p2 = m8 * pk;
  const c = m0 * p0 + m3 * p1 - m6 * p2;
  let t0 = m0 + c * p0, t1 = m3 + c * p1, t2 = m6 + c * p2;
  const tq = t0 * t0 + t1 * t1 - t2 * t2;
  const tk = 1 / Math.sqrt(tq > 1e-300 ? tq : 1e-300);
  t0 *= tk; t1 *= tk; t2 *= tk;
  let n0 = p1 * t2 - p2 * t1, n1 = p2 * t0 - p0 * t2, n2 = -(p0 * t1 - p1 * t0);
  const d = m6 * m6 + m7 * m7 > 0.5 * m8 * m8 ? (m0 * m7 - m1 * m6) * m5 + (m4 * m6 - m3 * m7) * m2 : m0 * (m4 * m8 - m5 * m7) - m1 * (m3 * m8 - m5 * m6) + m2 * (m3 * m7 - m4 * m6);   // (flipOf)
  if (d < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
  out[0] = t0; out[1] = n0; out[2] = p0;
  out[3] = t1; out[4] = n1; out[5] = p1;
  out[6] = t2; out[7] = n2; out[8] = p2;
  return out;
}
/**
 * The motion g, which leads two units off and more, brought back onto the group in `out` (alias-safe). A long walk leaves a small error on a far tile, and tidy, which divides the position by sqrt(z² - x² - y²), magnifies it, enough to
 * split one image into several. This keeps the spatial column, of the length sinh(d), and the directions of travel in the two frames: a boost along them, which carries what is across them over with the tile's parity (`flip`: it turns the
 * plane over).
 */
export function tidyDistantInto(out, g, flip) {
  const s = Math.hypot(g[2], g[5]), h = Math.hypot(1, s), t = Math.hypot(g[6], g[7]);
  const u = g[2] / s, v = g[5] / s, a = g[6] / t, b = g[7] / t;
  const k = flip ? -1 : 1;
  out[0] = h * u * a + k * v * b; out[1] = h * u * b - k * v * a; out[2] = g[2];
  out[3] = h * v * a - k * u * b; out[4] = h * v * b + k * u * a; out[5] = g[5];
  out[6] = s * a; out[7] = s * b; out[8] = h;
  return out;
}
/**
 * What a few products have left a hair beside the group, back on it, however far it leads: tidy, or where that would divide by what far out has no digits left, by the two ways of a far motion. So a generator that is seen from another place is
 * of the kind that it is. (Until Wed 30 Dec 2026 tidy did it all, and on the surfaces that one may type one mirror in six was a glide in the picture: asked to go along it, Play took another line, or none)
 */
export const tidyFar = (M) => (M[8] < 50 ? tidy(M) : tidyDistantInto([], M, flipOf(M) < 0));
