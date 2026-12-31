// clocks-far.js — a scroll of a ball by the far point, the one opposite the eye, on the two maps that go all the way round that (chart-carrier.js, `round`): the stereographic one, which has it nowhere, for ever farther out, and
// the equal-area disc, whose whole rim it is.
//
// By the far point a short straight way on the ball is a wide arc of the map: a step of a scroll's outline, and a line from the one side of its band to the other, which the painters draw as the chord. And a scroll that holds the far point is,
// on the map, all that lies outside of its outline. So where a scroll comes near, it is laid by the directions in which the far point sees it: a way on the ball from one place to another is cut at so many directions between the two, each cut
// put where the map has it, and what goes once round is laid as far out as the map goes.
//
// (Until Wed 30 Dec 2026 a piece of the band was left out there, if a corner of it had no place or a side of it was long, and the whole scroll if its middle had none. Under Play a large scroll at the edge of the picture was gone for up to 37
// pictures and back at a stroke, two to four times in ten seconds, and the equal-area disc of 222 lacked ink by its rim in most of its views, up to a fifth of what it shows.)

import { smoothRun, turnTo } from './clocks-outline.js';

const TAU = 2 * Math.PI;
const ARC = 0.3;    // a way is cut into curves for a canvas every so far round the far point, radians
const ROW = 1 / 16; // the mesh lays a stretch of the band in rows so long at the most, by the band's own length
const a = [0, 0, 0], b = [0, 0, 0], A = [0, 0], B = [0, 0], mid = [0, 0], end = [0, 0];   // (one way's, from the place a of the ball to the place b, and where the map has them)

/** From how far round on a step of the outline is laid so (a scroll of a few px has a few long steps). */
const wideOf = (M) => (M.K < 36 ? 0.3 : 0.1);
/** How near to the far point the middle of a scroll that reaches r is at the most, radians, where any of it is near. */
export const farReach = (r) => r + Math.max(0.8 * Math.sqrt(r), 1.7 * r);

/**
 * The stretches of a scroll's ladder that are near the far point, and the others, each as pairs of rungs [from, to, …], by the model M of its outline, the places X of that on the ball, in the picture's frame, and `pts` on the map C.round, px:
 * { X, az (in which direction from the far point each stands), near, runs, how, from (how far from the map's middle the nearest of its places is, px), side (so far round the straight sides go that the mesh lays a way in, radians) }; null where none
 * is near. `how`, for the mesh, of each piece from a rung to the next: 0, its lines are drawn straight, 1, it is laid by the directions, and 2, it is not in sight, for all of its places are farther from the middle than `beyond`, px.
 */
export function byFarPoint(M, X, pts, { cx, cy, R }, beyond) {
  const { n, tip } = M, last = M.rl.length - 1, az = new Float32Array(n), r = new Float32Array(n), near = [], runs = [], how = new Uint8Array(last), at = (i) => ((i % n) + n) % n;
  for (let i = 0; i < n; i++) { az[i] = Math.atan2(X[3 * i + 1], X[3 * i]); r[i] = Math.hypot(pts[2 * i] - cx, pts[2 * i + 1] - cy); }
  const wide = wideOf(M), isWide = (i, j) => X[3 * i + 2] + X[3 * j + 2] < 0 && Math.abs(turnTo(az[i], az[j])) > wide;
  // (is the chord of the line from i to j over a px off the way that it is, on the map?)
  const isOff = (i, j) => (r[i] + r[j]) * turnTo(az[i], az[j]) ** 2 > 16;
  let was = 0, from = 0, isNear = false;
  for (let k = 0; k <= last; k++) {
    const i = at(tip + k), j = at(tip - k), i1 = at(i + 1), j1 = at(j - 1), next = k < last ? bent(point(X, i1, 0, 0, a), point(X, j1, 0, 0, b)) : 0, goesWide = k < last && (isWide(i, i1) || isWide(j, j1));
    const now = k < last && (was > 0 || next > 0 || goesWide);
    // (the lines within a stretch are only how the mesh lays it: they are straight for as long as they are a px off at the most, and none of them lies beyond the next)
    if (k < last) how[k] = Math.min(r[i], r[i1], r[j], r[j1]) > beyond ? 2 : goesWide || Math.max(was, next) > 0.8 || (now && (isOff(i, j) || isOff(i1, j1))) ? 1 : 0;
    if (now !== isNear || k === last) { if (k > from) (isNear ? near : runs).push(from, k); from = k; isNear = now; }
    was = next;
  }
  return near.length ? { X, az, near, runs, how, from: Math.min(...r), side: Math.min(0.15, 2 / Math.sqrt(Math.min(R, beyond))) } : null;
}

/** The place of the ball the part f of the way from the point i of an outline to the point j, into o. */
const point = (X, i, j, f, o) => { for (let c = 0; c < 3; c++) o[c] = (1 - f) * X[3 * i + c] + f * X[3 * j + c]; return o; };
const way = (p) => Math.atan2(p[1], p[0]);
/**
 * How much a line across the band, from a to b on the ball, is laid as the way that it is there: 0, as the chord between the two on the map, as everywhere else, to 1. The chord cuts off so much of what the map has beyond the line, up to its end
 * at the far point, as the line goes round that beside how far it is from there, squared: from a quarter of it on the line begins to bend, and it is all bent where the chord would leave nothing. (Of two lines beyond that the farther one has the nearer chord.)
 */
function bent(a, b) {
  const z = a[2] + b[2];
  if (z >= 0) return 0;
  const far = Math.atan2(Math.hypot(a[0] + b[0], a[1] + b[1]), -z);
  return Math.max(0, Math.min(1, (2 * Math.abs(turnTo(way(a), way(b)))) / Math.max(far, 1e-9) - 1));
}

/** Where the map C.round has the place p of the ball, into o. */
function put({ cx, cy, out }, p, o) { const a = way(p), r = out(Math.sqrt(p[0] * p[0] + p[1] * p[1]), p[2]); o[0] = cx + r * Math.cos(a); o[1] = cy - r * Math.sin(a); return o; }
/** Where it has the place of the straight way from a to b that the far point sees in the direction `to`, `w` of it as it is there and the rest on the chord (bent); A, B: where it has the two ends. */
function cut({ cx, cy, out }, a, b, A, B, to, w, o) {
  const c = Math.cos(to), s = Math.sin(to), p = a[0] * s - a[1] * c, q = b[0] * s - b[1] * c, t = Math.abs(p - q) > 1e-12 ? Math.max(0, Math.min(1, p / (p - q))) : 0, u = 1 - t;
  const r = w * out(Math.abs((u * a[0] + t * b[0]) * c + (u * a[1] + t * b[1]) * s), u * a[2] + t * b[2]);
  o[0] = w * cx + r * c + (1 - w) * (u * A[0] + t * B[0]); o[1] = w * cy - r * s + (1 - w) * (u * A[1] + t * B[1]);
  return o;
}

/** On into the path g along that way, whose first end the path stands on: → how far round the far point it goes. */
function arc(g, C, w) {
  const from = way(a), by = turnTo(from, way(b)), parts = w > 0 ? Math.ceil(Math.abs(by) / ARC) : 0;
  put(C, a, A); put(C, b, B);
  if (!parts) { g.lineTo(B[0], B[1]); return by; }
  let x = A[0], y = A[1];
  for (let j = 1; j <= parts; j++) {
    cut(C, a, b, A, B, from + (by * (j - 0.5)) / parts, w, mid);
    if (j < parts) cut(C, a, b, A, B, from + (by * j) / parts, w, end); else { end[0] = B[0]; end[1] = B[1]; }
    g.bezierCurveTo((4 * mid[0] - end[0]) / 3, (4 * mid[1] - end[1]) / 3, (4 * mid[0] - x) / 3, (4 * mid[1] - y) / 3, end[0], end[1]);
    x = end[0]; y = end[1];
  }
  return by;
}
/** The stretch of a side of the band from the place u0 of its outline to the place u1, into the path g: → how far round it goes. (smoothRun, clocks-outline.js, where it goes straight enough) */
function side(g, C, it, M, u0, u1, start) {
  const { n } = M, { X, az } = it.far, wide = wideOf(M), at = (i) => ((i % n) + n) % n;
  let from = u0, turned = 0, first = start;
  for (let s = Math.floor(u0); s < u1; s++) {
    const i = at(s), j = at(s + 1), by = turnTo(az[i], az[j]), p = Math.max(u0, s), q = Math.min(u1, s + 1);
    if (!(X[3 * i + 2] + X[3 * j + 2] < 0 && Math.abs(by) > wide)) { turned += by * (q - p); continue; }
    if (p > from) smoothRun(g, it.pts, n, from, p, first);
    point(X, i, j, p - s, a); point(X, i, j, q - s, b);
    if (first && !(p > from)) { put(C, a, A); g.moveTo(A[0], A[1]); }
    turned += arc(g, C, 1);
    first = false; from = q;
  }
  if (first || u1 > from) smoothRun(g, it.pts, n, from, u1, first);
  return turned;
}

/** Of a near stretch of the scroll `it` (its places on the map `pts`, and `far`, byFarPoint's) the band between the places x0 and x1 of its ladder, as one shape, into the path g. */
export function layByFar(g, it, M, x0, x1) {
  const C = it.round, { X } = it.far, { n, tip } = M, at = (i) => ((i % n) + n) % n, on = (s, o) => { const i = Math.floor(s); return point(X, at(i), at(i + 1), s - i, o); };
  let turned = side(g, C, it, M, tip + x0, tip + x1, true);
  on(tip + x1, a); on(tip - x1, b); turned += arc(g, C, bent(a, b));
  turned += side(g, C, it, M, tip - x1, tip - x0, false);
  on(tip - x0, a); on(tip + x0, b); turned += arc(g, C, bent(a, b));
  // (once round: the far point is in it. All that lies outside, up to where the map ends, and a little over that, for the picture is cut there)
  if (Math.abs(turned) > Math.PI) { g.moveTo(C.cx + C.R + 2, C.cy); g.arc(C.cx, C.cy, C.R + 2, 0, turned > 0 ? TAU : -TAU, turned < 0); }
}
/** And the two sides of the band there, as lines, into the path e. */
export function edgeByFar(e, it, M, x0, x1) { side(e, it.round, it, M, M.tip + x0, M.tip + x1, true); side(e, it.round, it, M, M.tip - x1, M.tip - x0, true); }

// ---- the same for the mesh (clocks-mesh-gl.js), whose sides are straight
let TH = new Float64Array(512), PX = new Float64Array(512), PY = new Float64Array(512), count = 0, every = 0.1;   // (the places of a way: in which direction, and where; and how far apart the directions of the grid are)
function keep(th, x, y) {
  if (count === TH.length) [TH, PX, PY] = [TH, PX, PY].map((was) => { const more = new Float64Array(2 * was.length); more.set(was); return more; });
  TH[count] = th; PX[count] = x; PY[count++] = y;
}
/** Begin at the place a of the ball. */
function begin({ round, far }) { count = 0; every = far.side; put(round, a, A); keep(way(a), A[0], A[1]); }
/** On to the place b, and that is the next one's a: kept with it are the places between that the far point sees in the directions of a grid, the same for every way (`w`: bent; of a step of the outline that is shorter than one of the grid's none). */
function on(C, w, isLine) {
  const from = TH[count - 1], by = turnTo(way(a), way(b)), to = from + by, sign = by < 0 ? -1 : 1;
  put(C, a, A); put(C, b, B);
  if (w > 0 && (isLine || sign * by > every)) for (let k = sign > 0 ? Math.floor(from / every) + 1 : Math.ceil(from / every) - 1; sign * (to - k * every) > 1e-6; k += sign) { cut(C, a, b, A, B, k * every, w, mid); keep(k * every, mid[0], mid[1]); }
  keep(to, B[0], B[1]);
  a[0] = b[0]; a[1] = b[1]; a[2] = b[2];
}

/** The stretches of the ladder from the rung lo to the rung hi that are laid alike: plain(from, to), and round(from, to), the latter no longer than so many rungs. */
function alike(how, lo, hi, rungs, plain, round) {
  for (let k = lo, to; k < hi; k = to) {
    for (to = k + 1; to < hi && how[to] === how[k] && (how[k] !== 1 || to % rungs); ) to++;
    if (how[k] === 0) plain(k, to); else if (how[k] === 1) round(k, to);
  }
}
/** The band of such a scroll between two places of its ladder: plain(from, to) for each stretch whose lines are straight, and for the others strips of triangles, whose corners open(x, y) and next(x, y) take. */
export function bandByFar(it, M, lo, hi, plain, open, next) {
  if (!(hi > lo)) return;
  const C = it.round, { X, how } = it.far, { n, tip } = M, at = (i) => ((i % n) + n) % n, place = (s, o) => { const i = Math.floor(s); return point(X, at(i), at(i + 1), s - i, o); };
  const isFront = (s) => (s === lo || s === hi) && s > 0 && s < how.length;
  // (a line that a stretch of straight ones ends on is straight, too)
  const lineAt = (s) => (isFront(s) || (how[s] !== 0 && how[s - 1] !== 0) ? bent(a, b) : 0);
  const round = (s0, s1) => {
    place(tip + s0, a); begin(it);
    for (let k = Math.floor(s0) + 1; k < s1; k++) { place(tip + k, b); on(C, 1); }
    place(tip + s1, b); on(C, 1);
    place(tip - s1, b); on(C, lineAt(s1), true);
    for (let k = Math.ceil(s1) - 1; k > s0; k--) { place(tip - k, b); on(C, 1); }
    place(tip - s0, b); on(C, 1);
    place(tip + s0, b); on(C, lineAt(s0), true);
    row(C, open, next);
  };
  // (the piece k that a front stands in is laid by the directions wherever the front bends, too)
  const isRound = (s, k) => { if (!isFront(s) || how[k] === 2) return false; place(tip + s, a); place(tip - s, b); return how[k] === 1 || bent(a, b) > 0; };
  let from = lo, to = hi;
  if (isRound(lo, Math.floor(lo))) { from = Math.min(hi, Math.floor(lo) + 1); round(lo, from); }
  if (from < hi && isRound(hi, Math.ceil(hi) - 1)) to = Math.max(from, Math.ceil(hi) - 1);
  const k0 = Math.ceil(from), k1 = Math.floor(to);
  // (what the exposure takes of a front may be a part of one piece alone, and that piece out of sight: laid all the same, its two sides stood on two sides of the window, and what lies between them was all of it, for a picture or a few under Play)
  if (k0 > k1) { if (to > from && how[k1] !== 2) plain(from, to); } else {
    if (k0 > from && how[k0 - 1] !== 2) plain(from, k0);
    alike(how, k0, k1, Math.max(1, Math.round(ROW * how.length)), plain, round);
    if (to > k1 && how[k1] !== 2) plain(k1, to);
  }
  if (to < hi) round(to, hi);
}
/** What was kept is the outline of a row, once round it. One with the far point in it lies between that and the end of the map; another between the part of it that is nearer to the far point and the part that is farther. */
function row(C, open, next) {
  const m = count - 1;
  if (Math.abs(TH[m] - TH[0]) > Math.PI) {
    const R = C.R * (1 + (every * every) / 16);   // (sides that go a quarter of a px over the end of the map, and as much under it: nothing cuts the mesh there)
    for (let i = 0; i <= m; i++) { (i ? next : open)(PX[i], PY[i]); next(C.cx + R * Math.cos(TH[i]), C.cy - R * Math.sin(TH[i])); }
    return;
  }
  let lo = 0, hi = 0;
  for (let i = 1; i < m; i++) { if (TH[i] < TH[lo]) lo = i; if (TH[i] > TH[hi]) hi = i; }
  if (lo === hi) return;
  open(PX[lo], PY[lo]); next(PX[lo], PY[lo]);
  for (let u = lo, v = lo; u !== hi || v !== hi;) {
    const u1 = u + 1 < m ? u + 1 : 0, v1 = v ? v - 1 : m - 1, tu = u === hi ? Infinity : TH[u1], tv = v === hi ? Infinity : TH[v1];
    if (tu <= tv + 1e-6) u = u1;
    if (tv <= tu + 1e-6) v = v1;
    next(PX[u], PY[u]); next(PX[v], PY[v]);
  }
}
/** And its two sides: plain(from, to) for each stretch of the ladder whose sides are laid as any scroll's, and each(x, y) corner by corner, then done(), for the others. */
export function sidesByFar(it, M, plain, each, done) {
  const C = it.round, { X, how } = it.far, { n, tip } = M, at = (i) => ((i % n) + n) % n;
  alike(how, 0, how.length, Infinity, plain, (k0, k1) => {
    for (const way of [1, -1]) {
      const i = at(tip + way * k0); point(X, i, i, 0, a); begin(it);
      for (let k = k0 + 1; k <= k1; k++) { const j = at(tip + way * k); point(X, j, j, 0, b); on(C, 1); }
      for (let q = 0; q < count; q++) each(PX[q], PY[q]);
      done();
    }
  });
}
