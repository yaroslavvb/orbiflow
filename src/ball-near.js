// ball-near.js — Riemann's sphere over a flat surface, told from a place of its own picture, so that it can be zoomed into without end.
//
// His notes: Fri 18 Dec 2026, 10:02, "nice to have Infinite Zoom at some point, especially zooming into the Riemann sphere"; Mon 21 Dec, 12:50, "The infinite
// zoom should be point-dependent, so on the Riemann sphere I should be able to keep zooming in infinitely."
//
// Until Sun 27 Dec 2026 every painter made of a pixel a point of the unit ball, turned that by the ball's matrix, and divided two numbers that are both almost
// nothing by the plane's infinity, where the pieces are small enough to be worth a zoom. With the 24 bits of a card that was half a pixel off at 10,000 times,
// and from ten million on there was no picture.
//
// So all is told from one pixel of the picture, the ANCHOR (its middle, as a rule). On the ball's tangent there a place is a number s of two parts, in px. The
// stereographic picture of a ball is a Moebius map, and so the plane's place under the pixel is, exactly and at every zoom,
//
//      w = w0 + a s / (1 - b s)
//
// a says how the plane goes there (its units to a px, and which way), 1/b where infinity stands (px from the anchor), and w0, the anchor's own place on the
// plane, is worked out here in doubles, and folded here into the cell of whoever paints. None of s, a and b is the difference of two large numbers. At 8 times
// and less it is the picture that it was, to a thousandth of a pixel, and so there is one way at every zoom, and no place where one goes over into another.
//
//   ballOf(G)            the record of the chart's geometry G (euclid-chart.js), { at, p, c, k, room, a, b, w0 }: made when it is first asked for
//   viewFrom(…)          the ball's turn that such a record is of
//   placeAt, screenAt    from a pixel to the plane, told from the anchor's place, and back;  angleAt, onTheBall, edgeAt: what else the page asks of the chart
//   poseAt, setBall      what a painter is told: the piece's frame at the anchor, and the record
//   BALL_GLSL and the rest   the one text by which a shader knows of the ball. None may work it out for itself (test/ball-near.test.js)
//   turnFrom, turnPx, turnWay   the ball's turn in a step, which is told in px as well: beside a ball of a million million px an angle has no digits left

import { cross3 } from './gl-math.js';

/** Two numbers of two parts: their product, and one over the other. */
export const cmul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
export const cdiv = (p, q) => { const l = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / l, (p[1] * q[0] - p[0] * q[1]) / l]; };
const unit2 = (z) => { const l = Math.hypot(z[0], z[1]); return [z[0] / l, z[1] / l]; };
const scaled = (z, by) => [z[0] * by, z[1] * by];

/** The most units of the plane to one px: past it a pixel holds so many cells that it has their mean, whatever it is told. */
const UNITS_MOST = 1e12;
/** The largest ball that a shader is told of, px. A larger one differs from it by nothing that 24 bits can say, but by its edge, where every cell is thinner than a millionth of a px; and its numbers would run out of a float. */
const BALL_MOST = 1e14, EDGE_MOST = 1e7;
/** A corner of the picture is the anchor where infinity comes nearer to its middle than this part of its diagonal: there the plane has no place to be told from. */
const FAR_ENOUGH = 0.35;
/** How near to the anchor, and to a pixel that is asked for (placeAt), infinity is told to be at the least, px: at the point itself nothing may divide by nothing, and a millionth of a px beside it nobody sees. */
const FAR_LEAST = 1e-6;

/** The place that all others are told from, CSS px from the left and from the top, on a 16th of a px (which a float has to the last digit). far: where infinity stands, or null where the ball hides it. */
function anchorOf({ cx, cy, Rpx, W, H }, far) {
  const away = (p) => (far ? Math.hypot(p[0] - far[0], p[1] - far[1]) : Infinity);
  let at = [W / 2, H / 2];
  if (away(at) < FAR_ENOUGH * Math.hypot(W, H)) for (const p of [[0, 0], [W, 0], [0, H], [W, H]]) if (away(p) > away(at)) at = p;
  // (beside the ball: the nearest place of its edge, a little inside)
  const dx = at[0] - cx, dy = at[1] - cy, r = Math.hypot(dx, dy), least = Rpx - 0.25;
  return (r > least ? [cx + (dx * least) / r, cy + (dy * least) / r] : at).map((v) => Math.round(16 * v) / 16);
}

/** A number of two parts that is no shorter than `least`. */
const heldOff = (z, least) => { const l = Math.hypot(z[0], z[1]); return l >= least ? z : l > 0 ? scaled(z, least / l) : [least, 0]; };
/** The two directions of the ball's tangent at its point (p, c) that lie as the screen's right and up do. */
const tangentAt = ([x, y], c) => { const g = 1 / (1 + c); return [[1 - x * x * g, -x * y * g, -x], [-x * y * g, 1 - y * y * g, -y]]; };

/**
 * The record of a picture { cx, cy, Rpx, riemannView (the ball's turn, by rows), stereoR, W, H }:
 *   at     the anchor, CSS px from the left and from the top;  p, c: where it is on the ball, in radii from the ball's middle, y up, and how high over the edge
 *   k      1 over the ball's radius, px;  room: twice how far inside of the ball's edge the anchor is, px, as the edge bends
 *   a, b   how the plane goes there, and 1 over where infinity stands;  w0: the anchor's place on the plane
 */
export function nearOf(G, at = anchorOf(G, G.riemannView[8] < 0 ? [G.cx - G.Rpx * G.riemannView[2], G.cy + G.Rpx * G.riemannView[5]] : null)) {
  const { cx, cy, Rpx, riemannView: M, stereoR: S } = G, k = 1 / Rpx, dx = at[0] - cx, dy = cy - at[1];
  // (by the way to the edge, for of 1 - |p|² there is nothing left beside it)
  const inside = Rpx - Math.hypot(dx, dy), room = inside * (2 - inside * k), c = Math.sqrt(Math.max(0, k * room)), p = [dx * k, dy * k];
  const back = ([x, y, z]) => [0, 1, 2].map((i) => M[i] * x + M[3 + i] * y + M[6 + i] * z), q = back([...p, c]), f = back(tangentAt(p, c)[0]);
  if (q[2] < 0) {
    // (by infinity: its inverse, whose divisor is 2)
    const eta = heldOff([q[0] / (1 - q[2]), -q[1] / (1 - q[2])], 0.5 * FAR_LEAST * k), l2 = eta[0] ** 2 + eta[1] ** 2, e = unit2([f[0] + eta[0] * f[2], -f[1] + eta[1] * f[2]]);
    const b = cdiv(scaled(e, -0.5 * k), eta);
    return { at, p, c, k, room, a: cdiv(scaled(b, S * (1 + l2)), eta), b, w0: [(S * eta[0]) / l2, (-S * eta[1]) / l2] };
  }
  const z = [q[0] / (1 + q[2]), q[1] / (1 + q[2])], l2 = z[0] ** 2 + z[1] ** 2, e = scaled(unit2([f[0] - z[0] * f[2], f[1] - z[1] * f[2]]), 0.5 * k);
  return { at, p, c, k, room, a: scaled(e, S * (1 + l2)), b: cmul([z[0], -z[1]], e), w0: scaled(z, S) };
}

/**
 * The ball's turn, by rows, that such a record is of: the one in which the plane's place w0 is at the anchor { p, c }, and lies there as `way` says (a's own direction). An address tells a picture by those three (ball-words.js).
 */
export function viewFrom({ p, c }, w0, way, S) {
  // (by the nearer of the plane's origin and its infinity, as above)
  const far = Math.hypot(...w0) > S, u = far ? unit2(w0) : [1, 0], t = far ? cdiv([S, 0], w0) : scaled(w0, 1 / S), e = far ? scaled(cdiv(way, cmul(u, u)), -1) : way, s = far ? -1 : 1;
  const l = 1 + t[0] * t[0] + t[1] * t[1], g = (2 * (t[0] * e[0] + t[1] * e[1])) / l, q = [(2 * t[0]) / l, (2 * s * t[1]) / l, (s * (2 - l)) / l], f = [e[0] - g * t[0], s * (e[1] - g * t[1]), -s * g];
  const r = cross3(q, f), [X, Y] = tangentAt(p, c), P = [...p, c];
  return [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => X[i] * f[j] + Y[i] * r[j] + P[i] * q[j]));
}

/** The record of the chart's geometry G (euclid-chart.js): made when it is first asked for, and anew where somebody has put the picture elsewhere since. */
export function ballOf(G) {
  const has = G.near;
  if (has && has.cx === G.cx && has.cy === G.cy && has.Rpx === G.Rpx && has.view === G.riemannView && has.S === G.stereoR && has.W === G.W && has.H === G.H) return has;
  return (G.near = Object.assign(nearOf(G), { cx: G.cx, cy: G.cy, Rpx: G.Rpx, view: G.riemannView, S: G.stereoR, W: G.W, H: G.H }));
}

/** The place (x, y) of the picture as all are told from the anchor: px to the right and up. */
export const fromAnchor = (N, x, y) => [x - N.at[0], N.at[1] - y];

// ---- what the page asks of the chart (euclid-chart.js)

/** The plane's place under the pixel (x, y): { w: told from the anchor's (N.w0), px: how many px of the ball its unit has there, up: how high it stands over the ball's edge, in radii, e: the place on the ball, px from the anchor }, or null beside the ball. */
export function placeAt(N, x, y) {
  const { k, p, c } = N, d = fromAnchor(N, x, y), beyond = d[0] * (2 * p[0] + k * d[0]) + d[1] * (2 * p[1] + k * d[1]), room = N.room - beyond;
  if (!(room > 0)) return null;
  const up = Math.sqrt(k * room), z = -beyond / Math.max(1e-300, up + c), m = 1 - 0.25 * k * k * (d[0] * d[0] + d[1] * d[1] + z * z), lean = (d[0] * p[0] + d[1] * p[1]) / (1 + c) + z;
  const s = [(d[0] - p[0] * lean) / m, (d[1] - p[1] * lean) / m], bs = cmul(N.b, s), den = heldOff([1 - bs[0], -bs[1]], FAR_LEAST * Math.hypot(...N.b)), l = den[0] * den[0] + den[1] * den[1];
  return { w: cdiv(cmul(N.a, s), den), px: (m * l) / Math.hypot(...N.a), up, e: [d[0], d[1], z] };
}

/** Where on the screen the plane's place w, told from the anchor's, is: x and y, how high over the ball's edge (less than 0: behind the ball), and px, as above. Written into `out`, for the lists of marks ask it thousands of times a picture. */
export function screenAt(N, w, out = { x: 0, y: 0, up: 0, px: 0 }) {
  // (1e-290: the place that lies through the ball from the anchor, which is behind it)
  const { a, b, p, c, k } = N, dx = a[0] + b[0] * w[0] - b[1] * w[1], dy = a[1] + b[0] * w[1] + b[1] * w[0], l = Math.max(1e-290, dx * dx + dy * dy); if (l === 1e-290) { out.x = N.at[0] - (2 * p[0]) / k; out.y = N.at[1] + (2 * p[1]) / k; out.up = -c; out.px = 0; return out; }
  const x = (w[0] * dx + w[1] * dy) / l, y = (w[1] * dx - w[0] * dy) / l;
  const s2 = x * x + y * y, lean = x * p[0] + y * p[1], m = 1 + 0.25 * k * k * s2, h = 0.5 * k * s2, g = lean / (1 + c) + h;
  out.x = N.at[0] + (x - p[0] * g) / m; out.y = N.at[1] - (y - p[1] * g) / m; out.up = c - (k * (lean + h * c)) / m; out.px = Math.hypot(a[0], a[1]) / l / m;
  return out;
}

/** Which way on the screen a direction of the plane goes at its place w, radians, y down: by the two derivatives, not by two places. */
export function angleAt(N, w, dir) {
  const bw = cmul(N.b, w), den = [N.a[0] + bw[0], N.a[1] + bw[1]], s = cdiv(w, den), ds = cdiv(cmul(N.a, dir), cmul(den, den)), s2 = s[0] * s[0] + s[1] * s[1], sds = s[0] * ds[0] + s[1] * ds[1];
  const q = 0.25 * N.k * N.k, m = 1 + q * s2, dm = 2 * q * sds, h = 0.5 * N.k, [X, Y] = tangentAt(N.p, N.c);
  const goes = (i) => (ds[0] * X[i] + ds[1] * Y[i] - 2 * h * sds * N.p[i]) / m - ((s[0] * X[i] + s[1] * Y[i] - h * s2 * N.p[i]) * dm) / (m * m);
  return Math.atan2(-goes(1), goes(0));
}

/** The pixel (x, y), or, where that is beside the ball, the nearest place of its edge, a quarter of a px inside. */
export function onTheBall(N, x, y) {
  const r = 1 / N.k, to = [N.p[0] * r + x - N.at[0], N.p[1] * r + N.at[1] - y], l = Math.hypot(...to), in1 = (l - r + 0.25) / l;
  return l > r - 0.25 ? [x - to[0] * in1, y + to[1] * in1] : [x, y];
}
/** The edge of a ball that is larger than the picture of W by H, as far as it runs through that: a line of points as near to it as a twentieth of a px; or null where none of it is in the picture. */
export function edgeAt(N, W, H) {
  // (n: the way out to it from the anchor, far: how far that is; and at the distance t along it its bend has drawn it in by k t² / (1 + √(1 - k² t²)))
  const r = Math.hypot(...N.p), far = N.room / (1 + Math.sqrt(Math.max(0, 1 - N.k * N.room))), wide = Math.hypot(W, H), out = [];
  if (!(r > 0) || far > wide) return null;
  const n = [N.p[0] / r, N.p[1] / r], most = Math.min(wide, 0.999 / N.k), parts = Math.ceil((2 * most) / Math.min(wide, Math.sqrt(0.4 / N.k)));
  for (let i = 0; i <= parts; i++) { const t = most * ((2 * i) / parts - 1), o = far - (N.k * t * t) / (1 + Math.sqrt(1 - (N.k * t) ** 2)); out.push([N.at[0] + n[0] * o - n[1] * t, N.at[1] - (n[1] * o + n[0] * t)]); }
  return out;
}

// ---- the ball's turn in a step

/** The turn that takes the ball from the view A to the view B (by rows): its axis, as long as its angle. By the sine, which a small turn has to the last digit; its angle's cosine has none left. */
export function turnFrom(A, B) {
  const w = [0, 0, 0];
  let cos = -0.5;
  for (let j = 0; j < 3; j++) {
    const a = [A[j], A[3 + j], A[6 + j]], b = [B[j], B[3 + j], B[6 + j]];
    w[0] += 0.5 * (a[1] * b[2] - a[2] * b[1]); w[1] += 0.5 * (a[2] * b[0] - a[0] * b[2]); w[2] += 0.5 * (a[0] * b[1] - a[1] * b[0]);
    cos += 0.5 * (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  }
  const sin = Math.hypot(...w), by = sin > 0 ? Math.atan2(sin, cos) / sin : 1;
  return w.map((v) => v * by);
}
/** The part of that turn as a shader takes it (uBallTurn): as long as it goes at the ball's edge, px. */
export const turnPx = (turn, part, Rpx) => turn.map((v) => v * part * Rpx);
/** The same part as a matrix by columns, less the point itself, times the ball's radius, px: for the shaders that take many steps of one size. (1 - cos as twice the square of a sine) */
export function turnWay(turn, part, Rpx) {
  const angle = Math.hypot(...turn), [x, y, z] = angle > 0 ? turn.map((v) => v / angle) : [0, 0, 1], s = Math.sin(angle * part) * Rpx, h = Math.sin(0.5 * angle * part), o = 2 * h * h * Rpx;
  return [o * (x * x - 1), o * x * y + s * z, o * x * z - s * y, o * x * y - s * z, o * (y * y - 1), o * y * z + s * x, o * x * z + s * y, o * y * z - s * x, o * (z * z - 1)];
}

// ---- what a painter is told

/**
 * The plane's pose V (six numbers, two rows) as a painter takes it for places that are told from w0 (the record's, or on another chart the plane's own middle, [0, 0]): its slide is there, less whole steps of the painter's own cell
 * { e1, e2, inv }, so that a picture far out has as many digits left for the pattern as one at home (none: a rosette, whose plane repeats nothing). And after the six the steps that were taken off it, for what does not repeat by the cell.
 */
export function poseAt(V, w0, cell) {
  const x = V[0] * w0[0] + V[1] * w0[1] + V[2], y = V[3] * w0[0] + V[4] * w0[1] + V[5];
  if (!cell) return [V[0], V[1], x, V[3], V[4], y, 0, 0];
  const i = Math.round(cell.inv[0] * x + cell.inv[1] * y), j = Math.round(cell.inv[2] * x + cell.inv[3] * y), fx = i * cell.e1[0] + j * cell.e2[0], fy = i * cell.e1[1] + j * cell.e2[1];
  return [V[0], V[1], x - fx, V[3], V[4], y - fy, fx, fy];
}
/** Another pose of the same plane, that of a step ago, told at the same place and less the same steps as `pose`: folded by itself it would leap a cell within an exposure. */
export const poseBeside = (V, w0, pose) => [V[0], V[1], V[0] * w0[0] + V[1] * w0[1] + V[2] - pose[6], V[3], V[4], V[3] * w0[0] + V[4] * w0[1] + V[5] - pose[7], pose[6], pose[7]];
/** The record as the text below takes it. */
export function packNear(N) {
  const large = N.k < 1 / BALL_MOST, k = large ? 1 / BALL_MOST : N.k, room = large ? Math.max(Math.min(N.room, EDGE_MOST), N.c * N.c * BALL_MOST) : N.room, c = large ? Math.sqrt(k * room) : N.c;
  const a = scaled(N.a, 1 / Math.max(1, Math.hypot(...N.a) / UNITS_MOST));
  return { uBall0: [N.at[0], N.at[1], N.p[0], N.p[1]], uBall1: [k, 1 / (1 + c), c, room], uBall2: [a[0], a[1], N.b[0], N.b[1]], uBallPx: 1 / Math.hypot(...a) };
}
/** The record N told to a program whose text has BALL_GLSL in it (u: its uniforms' places). A program without it is told nothing. */
export function setBall(gl, u, N) {
  if (u.uBall0 == null) return;
  const { uBall0, uBall1, uBall2, uBallPx } = packNear(N);
  gl.uniform4f(u.uBall0, ...uBall0); gl.uniform4f(u.uBall1, ...uBall1); gl.uniform4f(u.uBall2, ...uBall2); gl.uniform1f(u.uBallPx, uBallPx);
}

export const BALL_GLSL = `
uniform vec4 uBall0;    // the anchor: where it is in the picture, CSS px from the left and from the top; and where on the ball, in its radii from its middle, y up
uniform vec4 uBall1;    // 1 over the ball's radius, px; c, how high the anchor stands over the ball's edge, in radii, and before it 1 / (1 + c); and twice its way to the edge, px
uniform vec4 uBall2;    // a and b (ball-near.js): how the plane goes there, its units to a px, and 1 over where infinity stands, px; numbers of two parts
uniform float uBallPx;  // px to the plane's unit at the anchor
vec2 ballMul(vec2 p, vec2 q) { return vec2(p.x * q.x - p.y * q.y, p.x * q.y + p.y * q.x); }
// The pixel \`pos\`, CSS px from the left and from the top, as it is told from the anchor, y up.
vec2 ballD(vec2 pos) { return vec2(pos.x - uBall0.x, uBall0.y - pos.y); }
// The place d px from the anchor, on the ball: from the anchor's own, px (z: toward the eye). room: twice how far inside of the ball's edge it is, px; up: how high it stands over that edge, in radii.
float ballBeyond(vec2 d) { return dot(d, 2.0 * uBall0.zw + uBall1.x * d); }
float ballRoom(vec2 d) { return uBall1.w - ballBeyond(d); }
vec3 ballAt(vec2 d, out float room, out float up) {
  float beyond = ballBeyond(d);
  room = uBall1.w - beyond;
  // (a pixel that the edge goes through shows what lies a thirtieth of a px inside of it. At the edge itself a px has a long way of the ball in it, and a shutter would draw that in)
  up = sqrt(uBall1.x * max(0.06, room));
  return vec3(d, -min(beyond, uBall1.w - 0.06) / (up + uBall1.z));
}
// The same as a point of the unit ball, for its shade and its turns; and how far outside of its edge the place is, px (inside: less than 0).
vec3 ballUnit(vec3 e, float up) { return vec3(uBall0.zw + uBall1.x * e.xy, up); }
float ballUp(vec3 e) { return uBall1.z + uBall1.x * e.z; }
float ballRim(float room) { return -room / (1.0 + sqrt(max(0.0, 1.0 - uBall1.x * room))); }
vec2 ballOut(vec2 d) { return normalize(uBall0.zw + uBall1.x * d); }   // (and the way out to it from there)
// That place of the ball on its tangent at the anchor, px, by the angles that things have there; m: how much smaller things are on the ball than there.
vec2 ballFlat(vec3 e, out float m) { m = 1.0 - 0.25 * uBall1.x * uBall1.x * dot(e, e); return (e.xy - uBall0.zw * (uBall1.y * dot(e.xy, uBall0.zw) + e.z)) / m; }
// And on the plane, told from the anchor's place. px: how many px of the ball the plane's unit has there.
vec2 ballPlane(vec3 e, out float px) {
  float m;
  vec2 s = ballFlat(e, m), den = vec2(1.0, 0.0) - ballMul(uBall2.zw, s);
  float l = max(1e-12, dot(den, den));
  px = max(1e-9, m * l * uBallPx);
  return ballMul(uBall2.xy, vec2(dot(s, den), s.y * den.x - s.x * den.y) / l);
}
`;
/** How the plane goes on from a place of the ball by a small way on that, de, px (ballStep); and from a pixel's by one CSS px to the right and one up (up: the place's, of ballAt). */
export const BALL_STEPS_GLSL = `
vec2 ballStep(vec3 e, vec3 de) {
  float m;
  vec2 p = uBall0.zw, s = ballFlat(e, m), den = vec2(1.0, 0.0) - ballMul(uBall2.zw, s);
  float l = max(1e-12, dot(den, den));
  vec2 g = ballMul(uBall2.xy, vec2(den.x * den.x - den.y * den.y, -2.0 * den.x * den.y)) / (l * max(l, 1e-9 / uBallPx) * m);
  return ballMul(g, de.xy - p * (uBall1.y * dot(de.xy, p) + de.z) + (0.5 * uBall1.x * uBall1.x * dot(e, de)) * s);
}
// (that small way, for a px to the right and for one up; p: the place on the unit ball, of ballAt, which has a height of its own for the edge itself. No height of the ball is too small beside a large one: a million times in all of the picture may stand
// lower than a thousandth, and with a least one of 0.003 here a pixel by the edge was told a seventeenth of what it takes in, and stood as noise)
vec3 ballRight(vec3 p) { return vec3(1.0, 0.0, -p.x / p.z); }
vec3 ballUpward(vec3 p) { return vec3(0.0, 1.0, -p.y / p.z); }
void ballSteps(vec3 e, float up, out vec2 dx, out vec2 dy) { vec3 p = ballUnit(e, up); dx = ballStep(e, ballRight(p)); dy = ballStep(e, ballUpward(p)); }
`;
/**
 * For a painter that averages over a pixel of its own: how long that is on the plane, as wide as the area it takes in, and by the depth it spans at the ball's edge. (px: ballPlane's; a px of the canvas: uInvPxScale)
 * But a pixel that is hundreds of times as long as wide has whole cells in it one behind the other, and by its area it took some spots of them for all: a hundred thousand times in and more that is every pixel beside the edge, and the Jets and
 * the Ripples stood there as a moire of dots. So one that is 500 times as long is as wide as that. (Up to 60 times none is 256 times as long.)
 */
export const BALL_PIXEL_GLSL = `
float ballPixel(float up, float px) { float one = sqrt(uInvPxScale.x * uInvPxScale.y), deep = 1.0 / max(up, sqrt(one * uBall1.x)); return one * mix(sqrt(deep), deep, smoothstep(256.0, 512.0, deep)) / px; }
`;
/**
 * For a shutter: where the spot at e (p: the same on the unit ball) is after the part t of a turn (turnPx). The sine and the cosine less one are by their series, to a millionth up to a turn of 1.5: a card's own
 * sine is good to so many places and not to so many digits, and beside a large ball that is all of the picture. In Node, and on a Mac's card, it would look right.
 */
export const BALL_MOVED_GLSL = `
uniform vec3 uBallTurn;  // the ball's turn in the step: its axis, as long as the turn goes at the ball's edge, px
vec3 ballTurned(vec3 e, vec3 p, vec3 turn, float t) {
  vec3 go = t * cross(turn, p);
  float x = t * t * uBall1.x * uBall1.x * dot(turn, turn);   // (the angle's square)
  return e + go * (1.0 - x / 6.0 * (1.0 - x / 20.0 * (1.0 - x / 42.0))) + (t * uBall1.x) * cross(turn, go) * (0.5 - x / 24.0 * (1.0 - x / 30.0 * (1.0 - x / 56.0)));
}
vec3 ballMoved(vec3 e, vec3 p, float t) { return ballTurned(e, p, uBallTurn, t); }
`;
/** For the shutters that ask the chart back: the place on the ball, px from the anchor, at which it shows the plane's place w (told from the anchor's). */
export const BALL_BACK_GLSL = `
vec3 ballFrom(vec2 w) {
  vec2 den = uBall2.xy + ballMul(uBall2.zw, w), p = uBall0.zw, s = vec2(dot(w, den), w.y * den.x - w.x * den.y) / max(1e-30, dot(den, den));
  float s2 = dot(s, s), lean = dot(s, p);
  return (vec3(s - (uBall1.y * lean) * p, -lean) - (0.5 * uBall1.x * s2) * vec3(p, uBall1.z)) / (1.0 + 0.25 * uBall1.x * uBall1.x * s2);
}
`;
/** How many times the way v goes from the place d (px from the anchor) until it comes to the ball's edge: fluid-shaders-common.js, rimAhead, by the ball's own numbers. */
export const BALL_AHEAD_GLSL = `
float ballAhead(vec2 d, vec2 v) {
  float room = ballRoom(d), b = dot(uBall0.zw + uBall1.x * d, v), a = max(1e-30, uBall1.x * dot(v, v)), q = sqrt(max(0.0, b * b + a * room));
  return b > 0.0 ? room / (q + b) : (q - b) / a;
}
`;
