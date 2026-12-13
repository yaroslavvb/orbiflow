// clocks.js — the Clocks print: one scroll for every copy of the surface's own piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Pure: no DOM (test/clocks.test.js); clocks-view.js draws it.
//
// His words (Fri 11 Dec 2026): "can you add another pattern in addition to jets which has an animation component?
// And it should be much simpler animation, maybe like spinning spirals something that I can see something that's
// much more obvious. So maybe I think earlier I had an animation of something filling up, like the bucket slowly
// filling up, and then emptying from the other side ... like a continuous thing. So add another layer that's there
// specifically to illustrate animation symmetry. ... look at the animations I've used for the animated groups fable."
// And of the first version, which drew that site's comma (Fri 11 Dec 2026, 11:01): "The commas look kind of ugly.
// Use the scrolls under clocks, the animated clocks. Use the sprite from the scrolls pattern rather commas".
//
// The figure is the Scrolls print's own (motifs.js): a band that comes in along a straight stem and coils round its
// eye. It has no symmetry of its own, so a turned copy looks turned and a mirrored copy mirrored. The animation is
// the Animated Groups site's "one-way wipe" (docs/js/motif.js), run along the band: in the first half of the period
// the colour runs in from the foot of the stem to the eye (the bucket fills), in the second it drains after itself,
// from the foot again (it empties from the other side). Always the same way; every moment of the period looks
// different from every other, and the round has no seam. (That site's notes say why not a spinning mark: inside a
// pattern that has turns of its own, a mark that turns reads as the pattern's turn and not as time.)
//
// The law drawn is the one the Jets are laid by ("Time + Color", tc-kernel.js): with φ = (σ, τ) the assignment's map,
// the scroll of the copy g · (piece) has the colour σ(g)(first colour) and does at the time t what the home copy's
// did at t − τ(g) T / m. Nothing here is a fluid: the picture has the law exactly, at every moment.

import { apply3, mul3, invIso } from './tc-group.js';
import { TC_PERIOD } from './tc-store.js';
import { scrollSpine } from './motifs.js';

export const CLOCK_PERIOD = TC_PERIOD;
/**
 * The scroll's reach is at least this part of the room its piece has round its place; it is then grown, as it
 * stands, for as long as it stays clear of the piece's walls by CLOCK_CLEAR of its reach.
 *
 * It is not turned to find more room. It was, at first (twelve turns were tried, and the one at which it grew
 * largest taken: a scroll in a long thin piece lay along it and was half as large again), and at a step of a slider
 * another turn would win and every scroll turn over at once: on a Length sweep of `3333` sixteen times, by a
 * twelfth of a turn to nearly a half (tools/clocks-slide.mjs; his rule of 30 Nov 2026 that nothing may jump while
 * a slider moves). Standing one way in its place's own frame, it goes with the piece: 257 of the 258 sweeps of
 * the pre-coded surfaces have no leap (the 258th is a Length of seven handles, where the fluid's ground itself
 * comes and goes).
 */
export const CLOCK_FILL = 0.84;
export const CLOCK_CLEAR = 0.07;
/** On a sphere a scroll reaches this far from its place at most (radians): one that went farther would wrap round. */
export const CLOCK_SPHERE_MOST = 1.05;
/**
 * And on the hyperbolic plane no farther than this, whatever room its piece has. A surface of handles has one piece
 * as large as the picture's whole disc (`ooo`: room for a scroll that reaches 2.2), and a scroll made to fill it
 * filled the picture: flat colour from side to side, and under Play a sheet of it going by. (His note of Fri 11 Dec
 * 2026, 15:15: "The clocks animation for OOO, it's obviously broken.") The Scrolls print's own largest figure
 * reaches 0.58; `3333` as it opens has room for 1.15.
 */
export const CLOCK_HYP_MOST = 1;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const frac = (x) => x - Math.floor(x);

// ---------------------------------------------------------------------------------------------------------------
// The scroll (the Scrolls print's lone figure: motifs.js, loneIn), in its own frame: y down, as the first version's
// comma had it; round the middle of its box, and scaled so that its farthest point is 1 from the middle.
//
// A scroll of K points along its middle line is { K, cap, n, u, spine, half, poly, lam, total, long, tip, rl }:
// u[i] the share of the line's length at point i; spine[i] and half[i] the middle line and the half width there;
// poly, the outline, n = 2 K + 2 cap points in this order:
//     the left side, K points from the foot of the stem to the eye        poly[i]
//     the round end at the eye, cap points                                 poly[K + j]
//     the right side, back from the eye to the foot                        poly[K + cap + (K − 1 − i)]
//     the round end at the foot, cap points                                poly[2 K + cap + j]
// lam[k]: how far along the band the outline's point k is, from the tip of the round end at the foot (0) to the tip
// of the one at the eye (total): a side's point is as far as its point of the middle line, a round end's as far as
// it stands along the band's own direction there.
//
// The outline is a ladder. Its rungs run across the band, K + cap + 1 of them from the foot's tip (rung 0, the
// outline's point `tip`) to the eye's tip: rung k joins the outline's points tip + k and tip − k (counted round the
// outline), which are equally far along the band, rl[k]. The part that is full is all of the band between two
// distances, and so between two places on the ladder (fillRungs): it lies in the scroll to the last digit, and it
// grows and shrinks through the round ends as evenly as along the band.
function scrollOf(K, cap, ref = null) {
  const S = scrollSpine([0.17, -0.2], 0.72, Math.PI, 1.05 * 0.72, K > 72 ? 8 : 4), fine = S.pts, len = [0];
  for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const long = len[len.length - 1];
  // K points evenly along the line, by its length
  const at = (d) => {
    let i = 1;
    while (i < fine.length - 1 && len[i] < d) i++;
    const f = len[i] > len[i - 1] ? (d - len[i - 1]) / (len[i] - len[i - 1]) : 0;
    return [fine[i - 1][0] + f * (fine[i][0] - fine[i - 1][0]), fine[i - 1][1] + f * (fine[i][1] - fine[i - 1][1])];
  };
  const spine = [], u = new Float64Array(K), half = [];
  for (let i = 0; i < K; i++) { u[i] = i / (K - 1); spine.push(at(long * u[i])); half.push(S.half(u[i])); }
  const dirAt = (i) => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(K - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const L = [], R = [], h0 = half[0], h1 = half[K - 1];
  for (let i = 0; i < K; i++) { const d = dirAt(i), h = half[i]; L.push([spine[i][0] - d[1] * h, spine[i][1] + d[0] * h]); R.push([spine[i][0] + d[1] * h, spine[i][1] - d[0] * h]); }
  // (a half circle round an end, an odd count of points so that one of them is its tip: at the eye from the left
  // side round the front to the right; at the foot from the right round the back to the left. `along`: how far
  // each of its points stands past the end, along the band)
  const round = (i, far) => {
    const d = dirAt(i), h = half[i], pts = [], along = [], sg = far ? 1 : -1;
    for (let k = 1; k <= cap; k++) { const a = (Math.PI * k) / (cap + 1), c = Math.cos(a) * sg, f = Math.sin(a) * sg; pts.push([spine[i][0] + h * (-d[1] * c + d[0] * f), spine[i][1] + h * (d[0] * c + d[1] * f)]); along.push(h * Math.sin(a)); }
    return { pts, along };
  };
  const eye = round(K - 1, true), foot = round(0, false);
  const poly = [...L, ...eye.pts, ...R.slice().reverse(), ...foot.pts], side = (i) => h0 + long * u[i];
  const lam = [...L.map((_, i) => side(i)), ...eye.along.map((x) => h0 + long + x), ...R.map((_, i) => side(K - 1 - i)), ...foot.along.map((x) => h0 - x)];
  // (the frame: the middle of the outline's box, and its farthest point at 1. The coarser scrolls take the finest
  // one's frame, `ref`, so that a scroll does not change its size or its place when it is drawn with fewer points.)
  let cx, cy, far = 0;
  if (ref) ({ cx, cy, far } = ref.frame); else {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    cx = 0.5 * (x0 + x1); cy = 0.5 * (y0 + y1);
    for (const q of poly) far = Math.max(far, Math.hypot(q[0] - cx, q[1] - cy));
  }
  // (y down: the model's second direction is taken the other way where the scroll is laid, buildClocks)
  const own = (q) => [(q[0] - cx) / far, -(q[1] - cy) / far];
  const n = poly.length, tip = 2 * K + cap + (cap - 1) / 2, rungs = K + cap + 1, rl = new Float64Array(rungs);
  for (let k = 0; k < rungs; k++) rl[k] = lam[(tip + k) % n] / far;
  rl[0] = 0;
  return { K, cap, n, tip, rl, frame: { cx, cy, far }, u, spine: spine.map(own), half: half.map((h) => h / far), poly: poly.map(own), lam: Float64Array.from(lam, (x) => x / far), total: (h0 + long + h1) / far, long: long / far };
}
/**
 * Seven places of the scroll's frame: its middle, one reach either way along each of its two directions, one aslant,
 * and one more aslant the other way. A small scroll is carried to the screen by the first six alone (buildClocks
 * gives them as `nodes`, points of the model): the map of the second order that takes them where they go takes the
 * rest of the outline with it. The seventh says whether it may: where that map puts it is compared with where the
 * chart does (clocks-view.js).
 */
/**
 * How much of a scroll there is at its size on the screen (its reach, css pixels): `clockBody`, the scroll itself, 0 a
 * round dot alone and 1 the scroll alone, the dot going as the scroll comes; and `clockEdge`, its outline, from nothing
 * to as wide and as strong as any. Both go with the size and neither has a step: his note of Fri 11 Dec 2026, 22:04,
 * "If I zoom out, the, the, the outline of the thing just appears and disappears". (Until then a scroll turned from a
 * dot into itself in the one frame that brought it past 4.2 px, and its outline came at 6 px and was whole at 8.)
 */
export const CLOCK_DOT = 4.2, CLOCK_WHOLE = 6, CLOCK_EDGE = 5, CLOCK_EDGED = 8.5;
const between = (px, a, b) => Math.max(0, Math.min(1, (px - a) / (b - a)));
export const clockBody = (px) => between(px, CLOCK_DOT, CLOCK_WHOLE);
export const clockEdge = (px) => between(px, CLOCK_EDGE, CLOCK_EDGED);

export const CLOCK_NODES = Object.freeze([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.75, -0.55]]);
/**
 * The scroll: 72 points along its line. And the finer and the coarser ones the picture draws by a scroll's size on
 * the screen, the finest first: 144 points for one that fills the picture (a sphere of four copies), down to 12
 * for one a dozen pixels across, of which a fine tiling has hundreds. (The picture draws a smooth curve through
 * the points of a large one, clocks-view.js, so that few are needed.)
 */
const FINEST = scrollOf(144, 15);
export const SCROLL = scrollOf(72, 9, FINEST);
export const SCROLLS = Object.freeze([FINEST, SCROLL, scrollOf(36, 7, FINEST), scrollOf(18, 5, FINEST), scrollOf(12, 3, FINEST)]);

/** The stretch of the band that is full at the part `ph` of the period (0 to 1), as shares of its length: [from, to]. */
export function fillSpan(ph) {
  const q = frac(ph);
  return q < 0.5 ? [0, 2 * q] : [2 * q - 1, 1];
}
/** How much of the band is full at the part `ph` of the period: 0 at the turn of the period, 1 half way. */
export const fillShare = (ph) => { const [a, b] = fillSpan(ph); return b - a; };

/** Where on the scroll's ladder the distance `level` along the band is: a rung's number, or a place between two. */
function rungAt(M, level) {
  const rl = M.rl, last = rl.length - 1;
  if (!(level > 0)) return 0;
  if (level >= M.total) return last;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rl[mid] <= level) lo = mid; else hi = mid; }
  return lo + (level - rl[lo]) / (rl[lo + 1] - rl[lo]);
}
/**
 * The full part of a scroll at the part `ph` of the period, as two places on the scroll's ladder: [from, to], each
 * a rung's number or a place between two rungs (from the foot's tip, 0, to the eye's, K + cap). null when nothing
 * is full. The full part is what lies between the two: along the outline's left side from the point tip + from to
 * the point tip + to, across, and back along the right side from tip − to to tip − from (clocks-view.js carries the
 * outline to the screen once and reads every copy's full part off it by this).
 */
export function fillRungs(ph, M = SCROLL) {
  const [f0, f1] = fillSpan(ph);
  if (!(f1 - f0 > 1e-6)) return null;
  return [rungAt(M, f0 * M.total), rungAt(M, f1 * M.total)];
}
/** The point of the outline at the place s round it (a point's number, or a place between two; counted round). */
export function outlineAt(M, s) {
  const n = M.n, i = Math.floor(s), t = s - i, a = M.poly[((i % n) + n) % n];
  if (!(t > 0)) return a;
  const b = M.poly[(((i + 1) % n) + n) % n];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
/** The full part as a polygon in the scroll's frame ([] when nothing is full). */
export function fillPoly(ph, M = SCROLL) {
  const span = fillRungs(ph, M), out = [];
  if (!span) return out;
  const run = (a, b) => {
    out.push(outlineAt(M, a));
    for (let i = Math.floor(a) + 1; i < b; i++) out.push(outlineAt(M, i));
    if (b > a) out.push(outlineAt(M, b));
  };
  run(M.tip + span[0], M.tip + span[1]);
  run(M.tip - span[1], M.tip - span[0]);
  return out;
}

/** Whether the point (x, y) of the scroll's frame lies in the scroll. */
export function inScroll(x, y, M = SCROLL) {
  const poly = M.poly;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}
/**
 * How far along the band the point (x, y) of the scroll's frame is, as a share of the band's length from the tip of
 * its round end at the foot (0) to the tip of the one at the eye (1): by the nearest point of the middle line, and
 * past an end of that line by how far the point stands on along it.
 */
export function alongScroll(x, y, M = SCROLL) {
  const sp = M.spine, u = M.u, K = M.K, h0 = M.half[0];
  let best = Infinity, at = 0, seg = 0, part = 0;
  for (let i = 0; i + 1 < K; i++) {
    const a = sp[i], b = sp[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
    if (d < best) { best = d; at = u[i] + t * (u[i + 1] - u[i]); seg = i; part = t; }
  }
  let lam = h0 + M.long * at;
  const past = (i, j, sign) => { const a = sp[i], b = sp[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (sign * ((x - (sign > 0 ? b[0] : a[0])) * (b[0] - a[0]) + (y - (sign > 0 ? b[1] : a[1])) * (b[1] - a[1]))) / l; };
  if (seg === 0 && part <= 0) lam = h0 - Math.max(0, past(0, 1, -1));
  else if (seg === K - 2 && part >= 1) lam = h0 + M.long + Math.max(0, past(K - 2, K - 1, 1));
  return Math.max(0, Math.min(1, lam / M.total));
}

// ---------------------------------------------------------------------------------------------------------------
// The three geometries: a point of the model, the two directions at it, and the way out from it.
const mink = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.sqrt(1 + x[0] * x[0] + x[1] * x[1])]
  : kind === 'S' ? (x) => { const l = Math.sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
export const clockDist = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, -mink(a, b)))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) : Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])));

/** Two unit directions at the point x, at right angles: [a, b] (as vectors of the model's own space). */
export function frameAt(kind, x) {
  if (kind === 'E') return [[1, 0, 0], [0, 1, 0]];
  const ip = kind === 'H' ? mink : dot3, sgn = kind === 'H' ? 1 : -1;
  // (the part of a vector e that lies along the surface at x: e + s <e, x> x, with <x, x> = -1 on the hyperboloid, 1 on the sphere)
  const along = (e) => { const k = sgn * ip(e, x); return [e[0] + k * x[0], e[1] + k * x[1], e[2] + k * x[2]]; };
  const unit = (v) => { const l = Math.sqrt(Math.max(1e-300, ip(v, v))); return [v[0] / l, v[1] / l, v[2] / l]; };
  const seed = kind === 'S' && Math.abs(x[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(along(seed));
  let b = along(kind === 'S' && Math.abs(x[1]) > 0.9 ? [0, 0, 1] : (seed[0] ? [0, 1, 0] : [0, 0, 1]));
  const k = ip(b, a);
  b = unit([b[0] - k * a[0], b[1] - k * a[1], b[2] - k * a[2]]);
  return [a, b];
}

/** The point at (u, v) from x: the distance hypot(u, v) along the direction u a + v b. */
export function outFrom(kind, x, fr, u, v) {
  const [a, b] = fr;
  if (kind === 'E') return [x[0] + u * a[0] + v * b[0], x[1] + u * a[1] + v * b[1], 1];
  const rho = Math.sqrt(u * u + v * v);
  if (!(rho > 1e-12)) return x.slice();
  const d = [(u * a[0] + v * b[0]) / rho, (u * a[1] + v * b[1]) / rho, (u * a[2] + v * b[2]) / rho];
  const c = kind === 'H' ? Math.cosh(rho) : Math.cos(rho), s = kind === 'H' ? Math.sinh(rho) : Math.sin(rho);
  return [c * x[0] + s * d[0], c * x[1] + s * d[1], c * x[2] + s * d[2]];
}

/** The other way round: where the point y stands as seen from x, (u, v) with hypot(u, v) its distance. */
export function seenFrom(kind, x, fr, y) {
  const [a, b] = fr;
  if (kind === 'E') return [(y[0] - x[0]) * a[0] + (y[1] - x[1]) * a[1], (y[0] - x[0]) * b[0] + (y[1] - x[1]) * b[1]];
  const ip = kind === 'H' ? mink : dot3, rho = clockDist(kind, x, y);
  if (!(rho > 1e-12)) return [0, 0];
  const s = kind === 'H' ? Math.sinh(rho) : Math.sin(rho);
  return [(rho * ip(y, a)) / s, (rho * ip(y, b)) / s];
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * How far the point x is from the wall between p0 and its copy w (the line of the points as far from the one as
 * from the other), on p0's side of it; less than nothing beyond it.
 */
export function wallDist(kind, p0, w, x) {
  const ax = p0[0] - w[0], ay = p0[1] - w[1];
  if (kind === 'E') { const l = Math.sqrt(ax * ax + ay * ay) || 1e-300; return ((x[0] - 0.5 * (p0[0] + w[0])) * ax + (x[1] - 0.5 * (p0[1] + w[1])) * ay) / l; }
  const az = p0[2] - w[2];
  if (kind === 'S') { const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1e-300; return Math.asin(Math.max(-1, Math.min(1, (x[0] * ax + x[1] * ay + x[2] * az) / l))); }
  return Math.asinh((x[0] * ax + x[1] * ay - x[2] * az) / Math.sqrt(Math.max(1e-300, ax * ax + ay * ay - az * az)));
}

/**
 * How much room the point x has in the piece round p0: its distance to the nearest wall; negative outside the piece.
 * `edge(x)`: more room there is not, whatever the walls say (a frieze's strip has edges that are no walls).
 *
 * (Until 11 Dec 2026 this was half of how much nearer x is to p0 than to the wall's copy of p0, which is the
 * distance to the wall only on the line through the two, and less everywhere else: no place had more of it than p0
 * itself. Every scroll stood on its piece's own point, however near a wall that was, and was sized by it: on 4∗2
 * a scroll was 0.38 of what its piece has room for, on 3∗4 0.17. His note of that day, 18:30: "in the four star
 * two, the clocks animation, there's a lot of empty space, too much".)
 */
export function roomAt(kind, p0, walls, x, edge = null) {
  let least = edge ? edge(x) : Infinity;
  for (const wl of walls) { const d = wallDist(kind, p0, wl.w, x); if (d < least) least = d; }
  return least;
}

/**
 * How a place of the piece is weighed when a scroll's place is found (roomiest): by its room to the power
 * ROOM_POWER, and by how near p0 it is (a bell ROOM_NEAR of the piece's reach wide), on a grid of ROOM_GRID steps
 * each way from p0. The piece's reach is ROOM_REACH times how far it goes from p0 in most directions (three in
 * four of ROOM_RAYS), and no more than ROOM_FAR on the hyperbolic plane, where a piece may go on for ever.
 */
export const ROOM_POWER = 8, ROOM_NEAR = 0.3, ROOM_GRID = 24, ROOM_RAYS = 32, ROOM_REACH = 1.5, ROOM_FAR = 3.5;
/** A flat piece open to more than this much of the directions round its own point goes on for ever (radians; a closed piece is open to nothing, up to rounding; the narrowest rosette's wedge the page takes is of some degrees). */
export const ROOM_OPEN = 1e-6;

/**
 * How far the piece round p0 goes from p0, straight out in each of ROOM_RAYS directions: where the way out meets
 * the first wall (Infinity where it meets none). Each is a continuous measure of the piece's shape: a wall that
 * comes into the list as a slider moves comes in at a corner of the piece, where the way out already ended.
 */
export function pieceRays(kind, p0, walls, edge = null, fr = frameAt(kind, p0)) {
  const out = new Array(ROOM_RAYS).fill(Infinity), [a, b] = fr;
  for (let k = 0; k < ROOM_RAYS; k++) {
    const th = (2 * Math.PI * k) / ROOM_RAYS, c = Math.cos(th), sn = Math.sin(th);
    const u = [c * a[0] + sn * b[0], c * a[1] + sn * b[1], c * a[2] + sn * b[2]];
    let t = Infinity;
    for (const wl of walls) {
      const w = wl.w, nx = p0[0] - w[0], ny = p0[1] - w[1], nz = p0[2] - w[2];
      let at = Infinity;
      if (kind === 'E') { const un = u[0] * nx + u[1] * ny; if (un < 0) at = (nx * nx + ny * ny) / (-2 * un); }
      else if (kind === 'S') at = Math.atan2(p0[0] * nx + p0[1] * ny + p0[2] * nz, -(u[0] * nx + u[1] * ny + u[2] * nz));
      else { const pn = p0[0] * nx + p0[1] * ny - p0[2] * nz, un = u[0] * nx + u[1] * ny - u[2] * nz; if (un < 0 && pn < -un) at = Math.atanh(pn / -un); }
      if (at < t) t = at;
    }
    // (a frieze's strip: its two edges are no walls, and end the way out all the same)
    if (edge && kind === 'E' && Math.abs(u[1]) > 1e-12) { const half = edge(p0) + Math.abs(p0[1]), at = (half - Math.sign(u[1]) * p0[1]) / Math.abs(u[1]); if (at < t) t = at; }
    out[k] = t;
  }
  return out;
}

/**
 * How much of the directions round p0 the piece is open to (radians, 0 to 2 pi): the ways out from p0 that meet no
 * wall. Nothing for a piece that is closed in, and for one whose only ways out are cusps; a rosette's wedge is open
 * to its own angle, a surface with a funnel to the angle the funnel's far edge is seen under. Exact, and it
 * changes by degrees as a slider moves (a funnel that closes to a cusp goes to nothing): each wall hides an arc of
 * the directions, centred on the way straight at it.
 */
export function openAngle(kind, p0, walls, fr = frameAt(kind, p0)) {
  if (kind === 'S' || !walls.length) return kind === 'S' ? 0 : 2 * Math.PI;
  const [a, b] = fr, arcs = [];
  for (const wl of walls) {
    const w = wl.w, n = [p0[0] - w[0], p0[1] - w[1], p0[2] - w[2]];
    const ip = kind === 'H' ? (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2] : (u, v) => u[0] * v[0] + u[1] * v[1];
    // (the way out u meets the wall where <u, n> < -<p0, n>; on the plane <p0, n> counts for nothing: half of the ways)
    const na = ip(a, n), nb = ip(b, n), rho = Math.hypot(na, nb), pn = kind === 'H' ? ip(p0, n) : 0;
    if (!(rho > 1e-300) || pn >= rho) continue;
    const mid = Math.atan2(-nb, -na), half = Math.acos(Math.max(-1, Math.min(1, pn / rho)));
    arcs.push([mid - half, mid + half]);
  }
  if (!arcs.length) return 2 * Math.PI;
  // (the arcs, each begun in [0, 2 pi), laid end to end once round)
  const TAU = 2 * Math.PI, list = arcs.map(([lo, hi]) => { const s0 = ((lo % TAU) + TAU) % TAU; return [s0, s0 + (hi - lo)]; }).sort((x, y) => x[0] - y[0]);
  let covered = 0, end = list[0][0];
  const first = list[0][0];
  for (const [lo, hi] of [...list, ...list.map(([lo, hi]) => [lo + TAU, hi + TAU])]) {
    if (lo >= first + TAU) break;
    const from = Math.max(lo, end), to = Math.min(hi, first + TAU);
    if (to > from) { covered += to - from; end = to; }
  }
  return Math.max(0, TAU - covered);
}

/**
 * Where a scroll stands in the piece round p0: { q, room }, the middle of the piece's room. Every place of the
 * piece within reach of p0 is weighed by its room (its distance to the nearest wall) raised to a power, and by how
 * near p0 it is; q is where the weights balance, as p0 sees the places (straight out from it, by distance and
 * direction). `most`: room beyond this is of no use to a scroll, and weighs no more.
 *
 * Why not the place with the most room. On the hyperbolic plane a piece often has two places with nearly the same
 * room (3333 has, under its Length slider), and which of them has more changes from one step of a slider to the
 * next: the scroll would leap between them (0.8 of its reach in one step, when this was tried on 11 Dec 2026). A
 * balance of weights moves as the piece's shape does. Between two such places it would stand in the neck, where
 * there is less room than at either: the weight for nearness to p0 keeps it at the nearer of the two.
 *
 * Nothing here may be read off the list of walls as a list: walls come into it and go out of it as a slider moves,
 * far from p0, and a measure that takes the farthest of them leaps when one does (the first cut of this did, at
 * 117 of 258 sweeps of the sliders). The reach is read off the piece's shape (pieceRays).
 *
 * A piece that goes on for ever (a rosette's wedge on the plane, a surface with a funnel) has no middle: its scroll
 * stands on p0, as it did. Whether a piece goes on for ever is a fact of its surface, and the caller says so
 * (`open`): on the hyperbolic plane it cannot be read off the walls, because a large piece's list of walls may
 * lack some (a surface of several handles), and what it lacks changes as a slider moves: a piece judged open by
 * its walls leapt between its point and its balance on ooo, oooo and o2222. On the plane a piece's walls are all
 * there, and a wedge that is open by its walls (openAngle) is taken as open whatever the caller said.
 *
 * What it gives (11 Dec 2026, 43 surfaces as they open): 0.93 of the most room any place of the piece has, or
 * more, and 0.98 in the middle of the list; standing on p0 gave 0.15 at the least (3∗4), 0.40 on 4∗2, and 0.90 in
 * the middle.
 */
export function roomiest(kind, p0, walls, edge = null, most = Infinity, open = false, turn = 0) {
  const fix = fixOf(kind), room = (x) => roomAt(kind, p0, walls, x, edge);
  const here = room(p0);
  if (!walls.length) return { q: p0.slice(), room: here };
  // Sample the same grid after a diagonal Cut of 2222. As in lay(),
  // the scroll's y axis points down, so its turn is negative in the plane.
  const c = Math.cos(turn), sn = Math.sin(turn);
  const fr = turn ? [[c, -sn, 0], [sn, c, 0]] : frameAt(kind, p0);
  // (a frieze's strip has edges that are no walls, and is closed in by them)
  if (open || (kind === 'E' && !edge && openAngle(kind, p0, walls, fr) > ROOM_OPEN)) return { q: p0.slice(), room: here };
  const rays = pieceRays(kind, p0, walls, edge, fr).sort((x, y) => x - y);
  const third = rays[Math.floor(0.75 * ROOM_RAYS)];
  const far = Math.min(kind === 'S' ? 0.9 * Math.PI : kind === 'H' ? ROOM_FAR : Infinity, ROOM_REACH * third);
  if (!(far > 0) || !Number.isFinite(far)) return { q: p0.slice(), room: here };
  const s = far / ROOM_GRID, bell = -1 / (2 * ROOM_NEAR * ROOM_NEAR * far * far);
  let su = 0, sv = 0, sw = 0;
  for (let i = -ROOM_GRID; i <= ROOM_GRID; i++) for (let j = -ROOM_GRID; j <= ROOM_GRID; j++) {
    const u = i * s, v = j * s, rho = Math.sqrt(u * u + v * v) / far;
    if (rho >= 1) continue;
    const r = Math.min(most, room(fix(outFrom(kind, p0, fr, u, v))));
    if (!(r > 0)) continue;
    // (a place near the rim of the reach counts for less, so that none comes in or goes out all at once)
    const t = rho > 0.8 ? (1 - rho) / 0.2 : 1, w = Math.pow(r, ROOM_POWER) * t * t * (3 - 2 * t) * Math.exp(bell * (u * u + v * v));
    su += w * u; sv += w * v; sw += w;
  }
  if (!(sw > 0) || !(here > 0)) return { q: p0.slice(), room: here };
  const du = su / sw, dv = sv / sw, q = fix(outFrom(kind, p0, fr, du, dv)), got = room(q);
  // A piece with arms that go on for ever (three mirrors with three open ends between them, ∗|∗|∗) has its balance
  // between the arms, near a wall or beyond one. So the scroll goes the whole way from p0 to the balance only where
  // the balance has as much room as p0, none of the way where it has half as much or less, and a part of the way in
  // between: by degrees, with no place where one answer gives way to another all at once. (The way from p0 to the
  // balance is straight, and a piece's walls are straight: it stays inside.)
  const share = got / here;
  if (share <= 0.5) return { q: p0.slice(), room: here };
  const t = Math.min(1, (share - 0.5) / 0.5), lam = t * t * (3 - 2 * t);
  if (lam >= 1) return { q, room: got };
  const y = fix(outFrom(kind, p0, fr, lam * du, lam * dv));
  return { q: y, room: room(y) };
}

/**
 * The print's own account of a surface's piece.
 *   grp: tcGroup(base) of the surface's own piece (kind, p0, faces: the symmetries across its walls, scale).
 *   tc:  the assignment's plan on that piece (tc-kernel.js, tcPlan(...).tc), or null where none is on.
 *   flat: a flat surface's lattice ({ e1, e2, inv, frieze, stripHalf }), so that a point far off is found without a
 *         long walk; and a frieze's strip, which the scroll stays in (the strip lies along y = 0, stripHalf either way).
 *   open: the piece goes on for ever (a rosette's wedge; a surface with a funnel or a half-funnel: the fluid's own
 *         piece says so, `rosette` and `hasFunnel`). Its scroll stands on the piece's own point (roomiest).
 * Gives { kind, p0, walls: [{ g, gInv, w, vi }], N, n, m, period, vals, mul, q, r, fr, bodies: the scroll's outline
 * as points of the model at the home copy, one for each of SCROLLS (fine to coarse), nodes: CLOCK_NODES there, tc
 * (what tcLocate reads a point's copy from) }, or null.
 */
export function buildClocks(grp, tc = null, flat = null, open = false) {
  // (a surface with no symmetry at all, the sphere 1 or the rosette 1•, has one copy, the whole of it, and no wall:
  // its one scroll stands at its point)
  if (!grp || !grp.faces || (!grp.faces.length && grp.kind === 'H')) return null;
  const kind = grp.kind, p0 = Array.from(grp.p0);
  const walls = tc && tc.walls && tc.walls.length === grp.faces.length
    ? tc.walls.map((wl) => ({ g: Array.from(wl.g), gInv: Array.from(wl.gInv), w: Array.from(wl.w), vi: wl.vi }))
    : grp.faces.map((M) => ({ g: Array.from(M), gInv: invIso(kind, M), w: fixOf(kind)(apply3(M, p0)), vi: 0 }));
  const on = !!(tc && tc.walls && tc.walls.length === grp.faces.length);
  const N = on ? tc.N : 1, vals = on ? tc.vals : [{ p: [0], t: 0 }], mulTab = on ? tc.mul : new Int16Array([0]);
  const edge = kind === 'E' && flat && flat.frieze && flat.stripHalf > 0 ? (x) => flat.stripHalf - Math.abs(x[1]) : null;
  const most = kind === 'S' ? CLOCK_SPHERE_MOST : kind === 'H' ? CLOCK_HYP_MOST : Infinity;
  const turn = flat?.scrollAngle || 0;
  let found = roomiest(kind, p0, walls, edge, most / CLOCK_FILL, open === true, turn);
  // A frieze's strip lies along y = 0. Where the scroll has as much room on the middle line of the strip as where
  // the balance put it, it stands on that line, as the Jets' band stands in the middle of the picture. His note of
  // Fri 11 Dec 2026, 22:11: "The star Infinity Infinity Clocks visualization is not centered. It should be
  // centered similar to the jets." (The balance is taken round the piece's own point, which may be anywhere in the
  // strip's height: on ∗∞∞ the scrolls stood half-way down the lower half, with less room than the middle has.)
  // Not where the line is a mirror or runs through the middle of a half turn: the scroll has no room on it.
  if (edge && Math.abs(found.q[1]) > 1e-12) {
    const mid = [found.q[0], 0, 1], there = roomAt(kind, p0, walls, mid, edge);
    if (there >= found.room - 1e-9) found = { q: mid, room: there };
  }
  const q = found.q;
  // (on a sphere a scroll reaches no farther than a third of the way round, whatever room its piece has; on a
  // plane with no wall, as far as the piece's own length)
  const free = !walls.length;
  const room = kind === 'S' ? Math.min(found.room, CLOCK_SPHERE_MOST / CLOCK_FILL) : free ? (grp.scale || 1) : found.room;
  if (!(room > 0) || !Number.isFinite(room)) return null;
  const fr = frameAt(kind, q), fix = fixOf(kind);
  // (the scroll's frame has y down: the model's second direction is taken the other way)
  const at = (th, sc, p) => { const c = Math.cos(th), sn = Math.sin(th); return fix(outFrom(kind, q, fr, sc * (c * p[0] - sn * p[1]), -sc * (sn * p[0] + c * p[1]))); };
  const fits = (th, sc) => sc <= most + 1e-12 && SCROLLS[3].poly.every((p) => roomAt(kind, p0, walls, at(th, sc, p), edge) >= CLOCK_CLEAR * sc);
  // (as it stands: CLOCK_FILL of the room always fits, since a point that far from the place has the rest of the
  // room left; from there it is grown to where it would come too near a wall)
  let r = Math.min(most, CLOCK_FILL * room);
  if (!free && r < most) {
    let lo = r, hi = Math.min(most, 3 * room);
    if (fits(turn, hi)) lo = hi;
    else for (let it = 0; it < 20; it++) { const mid = 0.5 * (lo + hi); if (fits(turn, mid)) lo = mid; else hi = mid; }
    r = lo;
  }
  const lay = (poly) => poly.map((p) => at(turn, r, p));
  // (what a point's copy is read from, where no assignment is on: one value for every copy)
  const plain = on ? null : {
    kind, N: 1, p0, scale: grp.scale || 1, mul: mulTab, inv: new Int16Array([0]), walls,
    lat: kind === 'E' && flat ? { e1: flat.e1, e2: flat.e2, inv: flat.inv, frieze: !!flat.frieze, pa: [0], pb: [0] } : null,
  };
  // (how far the scroll of a copy across a wall stands from this one, at most: a walk over the copies that a picture
  // shows has to go on through a copy whose scroll is that far outside it, since the next one's may be inside)
  let span = 0;
  for (const wl of walls) span = Math.max(span, clockDist(kind, q, fix(apply3(wl.g, q))));
  return {
    kind, p0, walls, N, vals, mul: mulTab, n: on ? tc.n : 1, m: on ? tc.m : 1, period: CLOCK_PERIOD, on,
    q, r, room, fr, turn, bodies: SCROLLS.map((M) => lay(M.poly)), nodes: lay(CLOCK_NODES), lay, tc: on ? tc : plain,
    scale: grp.scale || 1, span,
  };
}

/** The part of the period the copy of the value `vi` is at, at the time t (seconds): the home copy's, τ(vi) parts earlier. */
export const clockPhase = (set, vi, t) => frac(t / set.period - (set.m > 0 ? set.vals[vi].t / set.m : 0));
/** The number of the colour of the copy of the value `vi` (the home copy's is 0). */
export const clockColour = (set, vi) => (set.n > 1 ? set.vals[vi].p[0] : 0);

/**
 * The copies of the piece to draw, by walking over the walls from one copy: [{ M, vi, p, rank }], where M carries
 * the home copy onto the copy, vi is its value, and p is where it carries the scroll's place. `seed`: the copy to
 * start from ({ M, vi }; the home copy if left out). `keep(M, p)`: how large a copy is drawn, a number (0 or false: it
 * is not wanted; true counts as 1). It is asked once for each copy met; the walk goes on from wanted copies only,
 * and one step beyond them is looked at. At most `most` copies: the walk takes the largest copy it knows of next,
 * so that where `most` stops it, what is left out is no larger than anything taken (his note of Fri 11 Dec 2026,
 * 12:04: "the rim is blinking weirdly": a walk in the order of the steps left out whichever copies it came to
 * last, large ones among them, and other ones after the picture had moved a little).
 * The list has `has(p)`: whether a copy with its place at p was met and wanted.
 */
export function clockCopies(set, keep, seed = null, most = 3000, cache = null) {
  const kind = set.kind, N = set.N, fix = fixOf(kind);
  // (a copy is known by where it carries the scroll's place, which no symmetry but the identity leaves)
  const tol = kind === 'E' ? 1e-5 * (set.scale || 1) : 1e-5, cell = 8 * tol, sphere = kind === 'S';
  // A table of the places met, by cells of eight tolerances. A cell's key is a number (the walk is made while the
  // picture is dragged: a key written out as text, nine of them a look, was most of its time). A point within a
  // tolerance of a cell's side is looked for in the cell beyond that side too.
  // Mix the cell coordinates into a small integer key. Hash collisions use the same full coordinate test
  // as two points in one cell. Most cells contain one entry, so avoid a separate array per entry.
  const keyOf = (ix, iy, iz) => Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791);
  // Walk the same group in a new camera. Retain the neighbourhood of
  // each visited tile, never a screen rank or visibility decision. Limit
  // the table to a few views and release it on a change of surface.
  if (cache && (cache.set !== set || cache.seen.size > 6 * most)) {
    cache.set = set;
    cache.seen = new Map();
  }
  const seen = cache ? cache.seen : new Map();
  const visit = {}, taken = new Set();
  /**
   * The entry of the place (x, y, z) in the table, or null if there is none; with `add`, the place is then entered
   * (and null still given: it was not there). The walk is made while the picture is dragged: a place met before,
   * which two in three are, costs this one look and nothing more.
   */
  const look = (x, y, z, add) => {
    const fx = x / cell, fy = y / cell, fz = sphere ? z / cell : 0, ix = Math.round(fx), iy = Math.round(fy), iz = Math.round(fz);
    const edge = 0.5 - tol / cell;
    const ax = fx - ix > edge ? 1 : fx - ix < -edge ? -1 : 0, ay = fy - iy > edge ? 1 : fy - iy < -edge ? -1 : 0, az = !sphere ? 0 : fz - iz > edge ? 1 : fz - iz < -edge ? -1 : 0;
    for (let a = 0; a <= (ax ? 1 : 0); a++) for (let b = 0; b <= (ay ? 1 : 0); b++) for (let c = 0; c <= (az ? 1 : 0); c++) {
      for (let s = seen.get(keyOf(ix + a * ax, iy + b * ay, iz + c * az)); s; s = s.next) {
        if (Math.abs(s.p[0] - x) < tol && Math.abs(s.p[1] - y) < tol && Math.abs(s.p[2] - z) < tol) return s;
      }
    }
    if (add) {
      const key = keyOf(ix, iy, iz);
      added = { p: [x, y, z], next: null, visit: null, links: null, raw: null, pose: null };
      let tail = seen.get(key);
      if (tail) { while (tail.next) tail = tail.next; tail.next = added; }
      else seen.set(key, added);
    }
    return null;
  };
  let added = null;
  // the copies known of and not yet walked from, the largest on top (of equally large ones, the first met)
  const heap = [];
  const above = (a, b) => a.rank > b.rank || (a.rank === b.rank && a.seq < b.seq);
  const push = (x) => {
    let i = heap.length;
    heap.push(x);
    while (i > 0) { const j = (i - 1) >> 1; if (!above(heap[i], heap[j])) break; const t = heap[i]; heap[i] = heap[j]; heap[j] = t; i = j; }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let b = i;
        if (l < heap.length && above(heap[l], heap[b])) b = l;
        if (r < heap.length && above(heap[r], heap[b])) b = r;
        if (b === i) break;
        const t = heap[i]; heap[i] = heap[b]; heap[b] = t; i = b;
      }
    }
    return top;
  };
  const rankOf = (r) => (r === true ? 1 : r > 0 ? r : 0);
  const first = seed || { M: I3.slice(), vi: 0 }, p1 = fix(apply3(first.M, set.q));
  const origin = look(p1[0], p1[1], p1[2], true) || added;
  origin.visit = visit;
  const out = [];
  // (where each wall's symmetry carries the scroll's place: a copy's neighbour across a wall stands at the copy's
  // matrix times this, so that its place is known before its matrix is worked out)
  const beyond = set.walls.map((wl) => fix(apply3(wl.g, set.q)));
  let seq = 0, asked = 0;
  // (the first copy is walked from whether it is wanted or not: the picture's middle may stand on a copy too small to draw)
  const r1 = rankOf(keep(first.M, p1));
  push({ M: first.M, vi: first.vi, p: p1, e: origin, rank: r1 > 0 ? r1 : Infinity, seq: seq++, left: !(r1 > 0) });
  const walls = set.walls, hyp = kind === 'H', flat = kind === 'E';
  while (heap.length && out.length < most && asked < 6 * most) {
    const cur = pop(), C = cur.M;
    if (!cur.left) { out.push({ M: C, vi: cur.vi, p: cur.p, rank: cur.rank }); taken.add(cur.e); }
    const links = cache && (cur.e.links || (cur.e.links = []));
    for (let w = 0; w < walls.length; w++) {
      let e = links && links[w];
      if (!e) {
        const b = beyond[w];
        let x = C[0] * b[0] + C[1] * b[1] + C[2] * b[2], y = C[3] * b[0] + C[4] * b[1] + C[5] * b[2], z = C[6] * b[0] + C[7] * b[1] + C[8] * b[2];
        if (hyp) z = Math.sqrt(1 + x * x + y * y); else if (flat) z = 1; else { const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; }
        if (!Number.isFinite(x)) continue;
        e = look(x, y, z, true) || added;
        if (links) links[w] = e;
      }
      if (e.visit === visit) continue;
      e.visit = visit;
      const M = e.raw || (e.raw = mul3(C, walls[w].g));
      asked++;
      const r = rankOf(keep(M, e.p));
      if (!(r > 0)) continue;
      const pose = hyp ? (e.pose || (e.pose = tidyH(M))) : M;
      push({ M: pose, vi: set.mul[cur.vi * N + walls[w].vi], p: e.p, e, rank: r, seq: seq++, left: false });
    }
  }
  out.has = (p) => taken.has(look(p[0], p[1], p[2], false));
  // (whether the walk stopped at `most` with copies still waiting: what it left out is then no larger than `least`)
  out.cut = heap.length > 0 && out.length >= most;
  out.least = out.length ? out[out.length - 1].rank : 0;
  return out;
}

/** A motion of the hyperboloid, set right again after many products (its rows made to fit Minkowski's form). */
function tidyH(M) {
  // (Gram-Schmidt on the columns, the third the time-like one)
  // A walk may tidy thousands of matrices in one frame. Keep the columns in scalars and leave the
  // evaluation order of the projections and normalizations intact.
  const nt = Math.sqrt(Math.max(1e-300, -(M[2] * M[2] + M[5] * M[5] - M[8] * M[8])));
  const tx = M[2] / nt, ty = M[5] / nt, tz = M[8] / nt;
  const at = M[0] * tx + M[3] * ty - M[6] * tz;
  let ax = M[0] + at * tx, ay = M[3] + at * ty, az = M[6] + at * tz;
  const na = Math.sqrt(Math.max(1e-300, ax * ax + ay * ay - az * az));
  ax /= na; ay /= na; az /= na;
  const bt = M[1] * tx + M[4] * ty - M[7] * tz, ba = M[1] * ax + M[4] * ay - M[7] * az;
  const bx = M[1] + bt * tx - ba * ax, by = M[4] + bt * ty - ba * ay, bz = M[7] + bt * tz - ba * az;
  const nb = Math.sqrt(Math.max(1e-300, bx * bx + by * by - bz * bz));
  return [ax, bx / nb, tx, ay, by / nb, ty, az, bz / nb, tz];
}

/**
 * What the print shows at the point x (of the model, in the piece's frame) at the time t: which copy x lies in
 * ({ vi, colour, phase }), whether x is on that copy's scroll (`inside`), and whether the scroll is full there
 * (`full`). `locate(tc, x)`: tc-kernel.js's tcLocate. For the checks of the law.
 */
export function clockAt(set, locate, x, t) {
  const loc = locate(set.tc, x), vi = loc.vi, home = fixOf(set.kind)(apply3(loc.f, x));
  // (back into the scroll's own frame: out of the model's two directions, y turned down, and the scroll's turn undone)
  const uv = seenFrom(set.kind, set.q, set.fr, home), ux = uv[0] / set.r, uy = -uv[1] / set.r, tc = Math.cos(set.turn || 0), ts = Math.sin(set.turn || 0);
  const cx = tc * ux + ts * uy, cy = -ts * ux + tc * uy;
  const inside = cx * cx + cy * cy <= 1 && inScroll(cx, cy), ph = clockPhase(set, vi, t);
  let full = false;
  if (inside) { const [f0, f1] = fillSpan(ph), f = alongScroll(cx, cy); full = f1 - f0 > 1e-6 && f >= f0 && f <= f1; }
  return { vi, colour: clockColour(set, vi), phase: ph, inside, full, at: [cx, cy] };
}

