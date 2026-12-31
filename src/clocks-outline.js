// clocks-outline.js — a scroll's outline as a path on the screen: the whole of it or a stretch, smooth, or with straight
// sides where the scroll is small, and along the limb where a globe hides a part. And whether a place is in an outline, or
// how far from it.

import { SCROLLS } from './clocks.js';

const TAU = 2 * Math.PI;

// The smooth outline. Through the points P_0 … P_{n−1} of an outline on the screen goes one closed curve with no
// corner: between each point and the next an arc that leaves the one along the line from the point before it to the
// point after it, and comes into the other likewise (a cubic arc, which a canvas draws exactly; the curve that
// Catmull and Rom gave their names to). It passes through every point, so a scroll drawn with fewer points is the
// same scroll, and its round ends and its coil are round at any size. The place s round the outline (a point's
// number, or a place between two) is on the arc from the point floor(s). A stretch of the curve between two places
// is drawn by the same arcs, the first and the last cut short.

/** The whole smooth outline of the points pts (x, y pairs; n of them) into the path g. */
export function smoothAll(g, pts, n) {
  g.moveTo(pts[0], pts[1]);
  for (let i = 0; i < n; i++) {
    const h = i ? i - 1 : n - 1, j = i + 1 < n ? i + 1 : 0, k = j + 1 < n ? j + 1 : 0;
    const x1 = pts[2 * i], y1 = pts[2 * i + 1], x2 = pts[2 * j], y2 = pts[2 * j + 1];
    g.bezierCurveTo(x1 + (x2 - pts[2 * h]) / 6, y1 + (y2 - pts[2 * h + 1]) / 6, x2 - (pts[2 * k] - x1) / 6, y2 - (pts[2 * k + 1] - y1) / 6, x2, y2);
  }
  // (the last arc ends where the first began. No closePath here or anywhere the Clocks lay a path: in Chrome, closing a
  // figure of a path that already holds thousands of figures takes time by the length of the whole path, and a
  // frame's paths took a third of a second to build. A fill closes each figure by itself; a stroked outline ends on
  // its first point, under round caps.)
}

/**
 * The part from t0 to t1 (0 <= t0 <= t1 <= 1) of one arc of the smooth outline, into the path g: the arc from
 * (x0, y0) to (x3, y3) that bends toward (x1, y1) and (x2, y2). `first`: a stretch begins with this arc, with a line
 * to the part's first point (or, with `start`, a move to it). A stretch draws its whole arcs after the first itself:
 * this is too long for the script engine to inline, and a call of it for every arc took twice the time.
 */
function cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start) {
  if (first) {
    const u = 1 - t0, c0 = u * u * u, c1 = 3 * t0 * u * u, c2 = 3 * t0 * t0 * u, c3 = t0 * t0 * t0, x = c0 * x0 + c1 * x1 + c2 * x2 + c3 * x3, y = c0 * y0 + c1 * y1 + c2 * y2 + c3 * y3;
    if (start) g.moveTo(x, y); else g.lineTo(x, y);
  }
  if (!(t1 > t0)) return;
  if (t0 === 0 && t1 === 1) { g.bezierCurveTo(x1, y1, x2, y2, x3, y3); return; }
  // (the part of the arc between t0 and t1 is an arc of the same kind; its four points are the arc's own "blossom"
  // at (t0, t0, t1), (t0, t1, t1) and (t1, t1, t1), after the point it starts from)
  const u0 = 1 - t0, u1 = 1 - t1;
  const a0 = u0 * u0 * u1, a1 = 2 * t0 * u0 * u1 + u0 * u0 * t1, a2 = t0 * t0 * u1 + 2 * t0 * u0 * t1, a3 = t0 * t0 * t1;
  const b0 = u0 * u1 * u1, b1 = t0 * u1 * u1 + 2 * u0 * t1 * u1, b2 = 2 * t0 * t1 * u1 + u0 * t1 * t1, b3 = t0 * t1 * t1;
  const e0 = u1 * u1 * u1, e1 = 3 * t1 * u1 * u1, e2 = 3 * t1 * t1 * u1, e3 = t1 * t1 * t1;
  g.bezierCurveTo(
    a0 * x0 + a1 * x1 + a2 * x2 + a3 * x3, a0 * y0 + a1 * y1 + a2 * y2 + a3 * y3,
    b0 * x0 + b1 * x1 + b2 * x2 + b3 * x3, b0 * y0 + b1 * y1 + b2 * y2 + b3 * y3,
    e0 * x0 + e1 * x1 + e2 * x2 + e3 * x3, e0 * y0 + e1 * y1 + e2 * y2 + e3 * y3,
  );
}

/**
 * The stretch of the smooth outline from the place a to the place b (a <= b, counted on round the outline), into the
 * path g; it begins with a line to its first point (or, with `start`, a move to it). `lo`, `hi`: where the chart
 * shows a part of the outline only, the first and the last of its points that the curve may lean on (an arc at the
 * end of that part leaves along its own chord, not toward a point the chart has put elsewhere).
 */
export function smoothRun(g, pts, n, a, b, start, lo = -Infinity, hi = Infinity) {
  let first = true;
  for (let s = Math.floor(a); first || s < b; s++) {
    const t0 = s < a ? a - s : 0, t1 = s + 1 > b ? Math.max(t0, b - s) : 1;
    const i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0, h = s - 1 < lo ? i : i ? i - 1 : n - 1, k = s + 2 > hi ? j : j + 1 < n ? j + 1 : 0;
    // the arc's four points: its ends, and the two it bends toward
    const x0 = pts[2 * i], y0 = pts[2 * i + 1], x3 = pts[2 * j], y3 = pts[2 * j + 1];
    const x1 = x0 + (x3 - pts[2 * h]) / 6, y1 = y0 + (y3 - pts[2 * h + 1]) / 6, x2 = x3 - (pts[2 * k] - x0) / 6, y2 = y3 - (pts[2 * k + 1] - y0) / 6;
    if (!first && t0 === 0 && t1 === 1) g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    else cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start);
    first = false;
  }
}

/** The same stretch with straight sides: for a scroll so small that a curve between two of its points is under a pixel long. */
function flatRun(g, pts, n, a, b, start) {
  const s = Math.floor(a), f = a - s, i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
  const x = pts[2 * i] + f * (pts[2 * j] - pts[2 * i]), y = pts[2 * i + 1] + f * (pts[2 * j + 1] - pts[2 * i + 1]);
  if (start) g.moveTo(x, y); else g.lineTo(x, y);
  for (let q = s + 1; q < b; q++) { const k = ((q % n) + n) % n; g.lineTo(pts[2 * k], pts[2 * k + 1]); }
  if (!(b > a)) return;
  const e = Math.floor(b), fe = b - e, i2 = ((e % n) + n) % n, j2 = i2 + 1 < n ? i2 + 1 : 0;
  g.lineTo(pts[2 * i2] + fe * (pts[2 * j2] - pts[2 * i2]), pts[2 * i2 + 1] + fe * (pts[2 * j2 + 1] - pts[2 * i2 + 1]));
}

// A scroll that passes behind a limb (the globe's, Riemann's sphere's). A point of it that is hidden has its place
// on the limb, on the line from the middle through it. Between two hidden points the outline follows the limb, the
// short way round: what is drawn is then the part of the scroll that the globe shows, ending at the limb, whether
// the scroll is cut by it once or many times. `back[i]`: the point i is hidden. `limb`: { cx, cy, R }.
export const turnTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
/** Whether the place s of the outline is hidden (both points it lies between are), and then its angle on the limb. */
function limbPlace(pts, n, s, back, limb, out) {
  const e = Math.floor(s), t = s - e, i = ((e % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
  if (!back[i] || (t > 0 && !back[j])) return false;
  const ai = Math.atan2(pts[2 * i + 1] - limb.cy, pts[2 * i] - limb.cx);
  out[0] = t > 0 ? ai + t * turnTo(ai, Math.atan2(pts[2 * j + 1] - limb.cy, pts[2 * j] - limb.cx)) : ai;
  return true;
}
/** Along the limb from the angle a to the angle b, the short way. */
function limbArc(g, limb, a, b) {
  const d = turnTo(a, b);
  if (Math.abs(d) > 1e-9) g.arc(limb.cx, limb.cy, limb.R, a, a + d, d < 0);
}
/** smoothRun for such a scroll: the smooth outline where it is shown, the limb where it is hidden. */
export function limbRun(g, pts, n, a, b, start, back, limb) {
  let first = true;
  for (let s = Math.floor(a); first || s < b; s++) {
    const t0 = s < a ? a - s : 0, t1 = s + 1 > b ? Math.max(t0, b - s) : 1;
    const i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
    const x0 = pts[2 * i], y0 = pts[2 * i + 1], x3 = pts[2 * j], y3 = pts[2 * j + 1];
    if (back[i] && back[j]) {
      const ai = Math.atan2(y0 - limb.cy, x0 - limb.cx), d = turnTo(ai, Math.atan2(y3 - limb.cy, x3 - limb.cx)), A0 = ai + t0 * d, A1 = ai + t1 * d;
      if (first) { first = false; const x = limb.cx + limb.R * Math.cos(A0), y = limb.cy + limb.R * Math.sin(A0); if (start) g.moveTo(x, y); else g.lineTo(x, y); }
      if (t1 > t0 && Math.abs(A1 - A0) > 1e-9) g.arc(limb.cx, limb.cy, limb.R, A0, A1, d < 0);
      continue;
    }
    // (an arc leans on the points before and after it where they are shown; toward a hidden one it leaves along its own chord)
    const h0 = i ? i - 1 : n - 1, k0 = j + 1 < n ? j + 1 : 0, h = back[h0] || back[i] ? i : h0, k = back[k0] || back[j] ? j : k0;
    const x1 = x0 + (x3 - pts[2 * h]) / 6, y1 = y0 + (y3 - pts[2 * h + 1]) / 6, x2 = x3 - (pts[2 * k] - x0) / 6, y2 = y3 - (pts[2 * k + 1] - y0) / 6;
    if (!first && t0 === 0 && t1 === 1) g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    else cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start);
    first = false;
  }
}

/** Into the path `to` what was traced into another one, `path`: by one call at each of its places `at` (the matrices that addPath takes), or as it stands (null). */
export function stamp(to, path, at) { if (!at) to.addPath(path); else for (const m of at) to.addPath(path, m); }

/** The scroll's own outline in its own frame, for each fineness: its points as one array (x, y pairs), and as a closed path with straight sides. */
let canonPts = null, canonP = null;
export function canonPoints() {
  if (!canonPts) canonPts = SCROLLS.map((M) => { const a = new Float32Array(2 * M.n); for (let i = 0; i < M.n; i++) { a[2 * i] = M.poly[i][0]; a[2 * i + 1] = M.poly[i][1]; } return a; });
  return canonPts;
}
export function canonPaths() {
  if (!canonP && typeof Path2D === 'function') canonP = canonPoints().map((a, lod) => { const q = new Path2D(); flatAll(q, a, SCROLLS[lod].n); return q; });
  return canonP;
}

/** The whole outline of a small scroll, with straight sides (ending on its first point: see smoothAll). */
export function flatAll(g, pts, n) {
  g.moveTo(pts[0], pts[1]);
  for (let i = 1; i < n; i++) g.lineTo(pts[2 * i], pts[2 * i + 1]);
  g.lineTo(pts[0], pts[1]);
}

/**
 * The band between the places x0 and x1 of a scroll's ladder, as one closed shape into the path g: along the left
 * side from the one to the other, across, and back along the right side. [ka, kb]: the stretch of the ladder that
 * the chart shows, which the shape lies in. `it`: the scroll as laid ({ pts, flat, back, limb }).
 */
export function band(g, it, M, x0, x1, ka, kb) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, pts = it.pts;
  if (it.flat) { flatRun(g, pts, n, tip + x0, tip + x1, true); flatRun(g, pts, n, tip - x1, tip - x0, false); return; }
  if (it.back && it.limb) {
    // (where a front's two ends are both hidden, the front itself is: the shape goes on along the limb there)
    const back = it.back, limb = it.limb, la = [0], lb = [0];
    limbRun(g, pts, n, tip + x0, tip + x1, true, back, limb);
    if (limbPlace(pts, n, tip + x1, back, limb, la) && limbPlace(pts, n, tip - x1, back, limb, lb)) limbArc(g, limb, la[0], lb[0]);
    limbRun(g, pts, n, tip - x1, tip - x0, false, back, limb);
    if (limbPlace(pts, n, tip - x0, back, limb, la) && limbPlace(pts, n, tip + x0, back, limb, lb)) limbArc(g, limb, la[0], lb[0]);
    return;
  }
  smoothRun(g, pts, n, tip + x0, tip + x1, true, ka === 0 ? -Infinity : tip + ka, kb === last ? Infinity : tip + kb);
  smoothRun(g, pts, n, tip - x1, tip - x0, false, kb === last ? -Infinity : tip - kb, ka === 0 ? Infinity : tip - ka);
}

/** Whether the place (px, py) is inside the closed outline of the first n of the points pts (x, y pairs). */
export function ptInPoly(px, py, pts, n) {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i], yi = pts[2 * i + 1];
    const xj = pts[2 * j], yj = pts[2 * j + 1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** How far that place is from the outline: 0 inside it. (`mayHold`: false where it is known to lie outside, for an outline that goes round it on its far side) */
export function polyDist(px, py, pts, n, mayHold = true) {
  if (n < 3) return Infinity;
  if (mayHold && ptInPoly(px, py, pts, n)) return 0;
  let best2 = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[2 * j], ay = pts[2 * j + 1];
    const bx = pts[2 * i], by = pts[2 * i + 1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = ax + t * dx - px, ey = ay + t * dy - py;
    const d2 = ex * ex + ey * ey;
    if (d2 < best2) best2 = d2;
  }
  return Math.sqrt(best2);
}
