// open-end.js — a corner at infinity on the page's figures: two mirrors that come toward each other and never meet.
//
// His note of Fri 11 Dec 2026, 20:43, on ∗∞∞∞: "the shape visualization looked a little crooked. It needs to be
// improved. Maybe the infinity, instead of, drawing a point, it should, just leave them unmet, so we have a, [a sense
// of] this asymptotic thing". Until then such a corner was a horn that curled into half a pipe and was pinched to a
// hair at its tip. Now its two mirrors run on side by side, each the other's mirror image about the corner's own
// axis, the room between them less and less and never nothing, and fade out still apart: the end is open, and goes on.
//
// One law for every such end (a plate's, figure-plate.js; a cup's on a ball and a tube's rim, gl3-mesh.js).

import { tangential } from './tree.js';
import { smooth, smoothstep } from './gl-math.js';

const TAU = 2 * Math.PI;

/** A plate's end: its mouth opens MOUTH_AT times as far out as its corner stands, MOUTH_HALF to each side of its
 *  axis, and it runs on for HORN_LEN. */
export const MOUTH_AT = 1.04, MOUTH_HALF = 0.075, HORN_LEN = 0.74;
/** The law: how fast the two mirrors close (in shares of the end's length), the share of the mouth that is left
 *  between them however far out, how thin they grow (1: as on the plate), and from where on they fade. */
export const HORN_FALL = 2.6, HORN_GAP = 0.4, HORN_HAIR = 0.55, HORN_FADE = 0.35, HORN_STEPS = 22;
/** Into how many parts an end's sheet is cut from the one mirror to the other. The figure's own sheet has as many across
 *  the mouth, at the same places, so that the two share their points there and nothing shows between them. */
export const END_COLS = 8;

/** Half the room between the two mirrors a part `t` of the way out, in shares of the mouth's. */
export const endHalf = (t) => HORN_GAP + (1 - HORN_GAP) * Math.exp(-HORN_FALL * t);
/** How thick the mirrors are there (1: as on the plate). */
export const endThin = (t) => 1 - (1 - HORN_HAIR) * Math.pow(t, 0.8);
/** How much of it is left to see there: all of it as far as HORN_FADE, nothing at the end. */
export const endLeft = (t) => 1 - smoothstep(HORN_FADE, 1, t);

/** An open cusp horn (a cone point of order ∞ with no mirror, on a ball or a plate): it leaves its foot smoothly,
 *  narrows asymptotically to CUSP_GAP of its foot's radius (never closing to a cap or needle point), takes its
 *  feature's colour before CUSP_FADE, and fades smoothly to nothing beyond CUSP_FADE. */
export const CUSP_GAP = 0.24, CUSP_FALL = 2.6, CUSP_FADE = 0.42;
/** Half-width of a cusp horn relative to its foot radius at progress `s` in [0, 1] (and smoothly flared for s < 0). */
export const cuspHalf = (s) => CUSP_GAP + (1 - CUSP_GAP) * Math.exp(-CUSP_FALL * s);
/** Feature colour blend (0 = figure teal/sand, 1 = feature colour) along a cusp horn. */
export const cuspTint = (s) => smooth((s - 0.16) / 0.28);
/** Opacity along a cusp horn: solid up to CUSP_FADE, then fading smoothly to 0 at s = 1. */
export const cuspLeft = (s) => 1 - smoothstep(CUSP_FADE, 1, s);
/** How fast each mirror of a plate's end comes in at the mouth: its slope to the axis. The plate's edges arrive with
 *  this slope (figure-plate.js), so that a mirror runs on into its side of the end with no bend. */
export const HORN_SLOPE = (HORN_FALL * (1 - HORN_GAP) * MOUTH_HALF) / HORN_LEN;

/** The ends of a plate's contour: for every open mouth at a corner at infinity { gap, mouth, half, tip, dir, side,
 *  rows }, a row being { t, a, b, mid, half, thin, left }: the two mirrors' points, the middle between them, half the
 *  room, how thick the mirrors are there (1 as on the plate) and how much of it is left to see (1 all, 0 nothing).
 *  The axis (`dir`) is square to the mouth, and the two sides are mirror images about it. */
export function hornsOf(contour) {
  const N = contour.length, out = [];
  for (let g = 0; g < N; g++) {
    const a = contour[g], b = contour[(g + 1) % N];
    if (a.mirror || !a.ideal || !b.ideal) continue;
    const mid = [(a.u + b.u) / 2, (a.v + b.v) / 2], half = Math.hypot(b.u - a.u, b.v - a.v) / 2;
    if (!(half > 1e-6)) continue;
    const side = [(a.u - mid[0]) / half, (a.v - mid[1]) / half], out1 = -side[1] * mid[0] + side[0] * mid[1] >= 0 ? 1 : -1;
    const dir = [-side[1] * out1, side[0] * out1], rows = [];
    for (let k = 0; k <= HORN_STEPS; k++) {
      const t = k / HORN_STEPS, w = half * endHalf(t), m = [mid[0] + dir[0] * HORN_LEN * t, mid[1] + dir[1] * HORN_LEN * t];
      rows.push({ t, mid: m, half: w, a: [m[0] + side[0] * w, m[1] + side[1] * w], b: [m[0] - side[0] * w, m[1] - side[1] * w], thin: endThin(t), left: endLeft(t) });
    }
    out.push({ gap: g, mouth: mid, half, dir, side, tip: [mid[0] + dir[0] * HORN_LEN, mid[1] + dir[1] * HORN_LEN], rows });
  }
  return out;
}

/** How far out a corner stands on the plate, in shares of a corner at infinity's, by the power of how far out it is in
 *  Poincaré's disc: below 1, so that a sharp triangle (∗23∞) still has a body. */
const REACH = 0.4;
/** How much it is drawn out along a cut and in across it, for each unit that the cut is longer than at home (figure.js has
 *  as much for ∗2223), and the most, whatever its cuts (both as the logarithm of how much longer, and how much narrower). */
const DRAW_OUT = 0.14, MOST_OUT = 0.5;
/** The circle that touches every side, of a polygon that has none because it is flat: 2, 2, ∞, which is a surface's mirror
 *  only with a cone point inside (3∗22∞). With the 0 that it is, both its corners stood in the plate's middle. */
const FLAT_ROOM = 0.3;

/** Which two sides of a mirror polygon of K corners each of its cuts runs between, in the order of the cuts (tree.js: up
 *  to eight corners a chain, every cut to the last side; from nine on a tree). Side i goes from corner i to the next. */
export function arcSides(K) {
  if (K <= 8) return Array.from({ length: Math.max(0, K - 3) }, (_, j) => [j + 1, K - 1]);
  const out = [], a = Math.floor(K / 3), b = Math.floor((2 * K) / 3);
  const part = (lo, hi) => { if (lo === hi) return; const mid = (lo + hi) >> 1; part(lo, mid); part(mid + 1, hi); out.push([(lo + K - 1) % K, hi]); };
  part(0, a - 1); part(a, b - 1); part(b, K - 1);
  return out;
}

/**
 * Where the corners of a mirror polygon with a corner at infinity stand on its plate, in shares of the furthest:
 * [{ u, v, ax }], `ax` the way each corner's own axis points. They stand as in the polygon the surface opens with, the
 * one with a circle that touches every side (tree.js, tangential): each corner's axis goes through the middle, so
 * corners that are alike on the surface are alike here (∗∞∞∞ has a symmetry of three, ∗∞∞∞∞ of four, ∗∞∞∞∞∞ of five).
 * And upright: if the figure has a left and a right that are alike, its axis stands upright, a corner at its top and a
 * side at its foot, a corner at infinity before another; if it has none, its one corner at infinity (or the first)
 * points up. `lens`, the lengths of its cuts: the polygon is drawn out along a cut that is longer than at home, and
 * drawn in across it, so that the line that stands for the cut on the plate grows as its Length does.
 */
export function openLayout(orders, lens = []) {
  const K = orders.length, T = tangential(orders), room = T.r > 1e-6 ? T.r : FLAT_ROOM, far = (i) => orders[((i % K) + K) % K] === Infinity;
  const reach = orders.map((m) => (m === Infinity ? 1 : Math.pow(Math.tanh(Math.asinh(Math.sinh(room) / Math.sin(Math.PI / (2 * m))) / 2), REACH)));
  // (the axes of symmetry: the reflection that takes corner i to corner c - i. Each has two ends, at a corner or
  // halfway along a side: `rank` says which of them all goes to the top. Four corners: a side before a corner, so that
  // the figure stands on one and its cut runs across it)
  let up = null, best = -1;
  const take = (at, rank) => { if (rank > best) { best = rank; up = at; } };
  for (let c = 0; c < K; c++) {
    let same = true;
    for (let i = 0; i < K && same; i++) same = orders[i] === orders[(c - i + K) % K];
    if (!same) continue;
    for (const j of [c / 2, (c + K) / 2]) {
      if (Number.isInteger(j)) take(T.theta[j % K], far(j) ? 4 : K % 2 ? 3 : 1);
      else take(T.touch[Math.floor(j) % K], (far(Math.floor(j)) && far(Math.ceil(j)) ? 2 : 0) + (K === 4 ? 3 : 0));
    }
  }
  if (up === null) { let i = orders.indexOf(Infinity); if (i < 0) i = 0; up = T.theta[i]; }
  const at = orders.map((m, i) => { const a = T.theta[i] - up + TAU / 4, ax = [Math.cos(a), Math.sin(a)]; return { u: reach[i] * ax[0], v: reach[i] * ax[1], ax }; });
  // (what its cuts ask for, all together: each the way it runs across the polygon, from the middle of its one side to the
  // middle of its other. A way and the way back are one, so they are added up by twice their angle)
  let x2 = 0, y2 = 0;
  arcSides(K).forEach(([a, b], j) => {
    const home = 2 * T.gap(a, b), [cu, cv] = ['u', 'v'].map((k) => at[b][k] + at[(b + 1) % K][k] - at[a][k] - at[(a + 1) % K][k]), turn = 2 * Math.atan2(cv, cu), s = DRAW_OUT * ((lens[j] ?? home) - home);
    x2 += s * Math.cos(turn); y2 += s * Math.sin(turn);
  });
  const asked = Math.hypot(x2, y2);
  if (asked < 1e-9) return at;
  const w = Math.exp(MOST_OUT * Math.tanh(asked / MOST_OUT)), way = Math.atan2(y2, x2) / 2, cu = Math.cos(way), cv = Math.sin(way);
  const draw = (x, y) => { const d = (x * cu + y * cv) * (w - 1 / w); return [x / w + d * cu, y / w + d * cv]; };
  return at.map((q) => { const [u, v] = draw(q.u, q.v), [x, y] = draw(q.ax[0], q.ax[1]), l = Math.hypot(x, y); return { u, v, ax: [x / l, y / l] }; });
}

/** The smallest circle round the points [u, v, room] (room: how much is kept clear round the point): { u, v, r }. A
 *  plate with a corner at infinity reaches further one way than another, and the picture is framed by this. */
export function roundAbout(pts) {
  const holds = (c, p) => Math.hypot(p[0] - c[0], p[1] - c[1]) <= c[2] + 1e-9;
  const two = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2];
  const three = (a, b, c) => {
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = 2 * (bx * cy - by * cx);
    if (Math.abs(d) < 1e-12) return two(a, b);
    const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy, x = (cy * b2 - by * c2) / d, y = (bx * c2 - cx * b2) / d;
    return [a[0] + x, a[1] + y, Math.hypot(x, y)];
  };
  let c = [pts[0][0], pts[0][1], 0];
  for (let i = 1; i < pts.length; i++) {
    if (holds(c, pts[i])) continue;
    c = [pts[i][0], pts[i][1], 0];
    for (let j = 0; j < i; j++) {
      if (holds(c, pts[j])) continue;
      c = two(pts[i], pts[j]);
      for (let k = 0; k < j; k++) if (!holds(c, pts[k])) c = three(pts[i], pts[j], pts[k]);
    }
  }
  return { u: c[0], v: c[1], r: pts.reduce((r, p) => Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1]) + p[2]), 0) };
}

/** How steeply the sheet of a plate with a corner at infinity rises from its mirrors (1: straight up to the middle). */
const SHEET_RISE = 1.35;

/**
 * How high the sheet of a plate with a corner at infinity stands over the plane of its mirrors, as a function of
 * (u, v): nothing at a mirror, the plate's `dome` where the mirrors are furthest off, and along an end less and less,
 * with the room between its two. `lines`: the mirrors, as polylines; `inside`: points of the plate to look for the
 * middle among. How far a point is from the mirrors is read off all of them at once (the sum over them of
 * 1 / distance^3, which beside one straight mirror gives its distance), so that the sheet has no crease where the part
 * next to one mirror ends and the part next to another begins: the creases, lit from one side, were half of what
 * looked crooked.
 */
export function sheetOf(lines, dome, inside) {
  const seg = [];
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], b = l[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L > 1e-9) seg.push(a[0], a[1], dx / L, dy / L, L);
  }
  const n = seg.length;
  const off = (u, v) => {
    let sum = 0;
    for (let k = 0; k < n; k += 5) {
      const x = u - seg[k], y = v - seg[k + 1], cx = seg[k + 2], cy = seg[k + 3], s1 = -(x * cx + y * cy), s2 = s1 + seg[k + 4], h = x * cy - y * cx;
      const d2 = h * h, q1 = s1 * s1, q2 = s2 * s2;
      if (d2 > 1e-9 * Math.min(q1, q2) && d2 > 1e-16) sum += (s2 / Math.sqrt(q2 + d2) - s1 / Math.sqrt(q1 + d2)) / d2;
      else if (s1 * s2 <= 0) return 0;                                  // (on the mirror)
      else sum += 0.5 * Math.abs(1 / q1 - 1 / q2);                      // (in line with it, beyond its end)
    }
    return sum > 0 ? Math.sqrt(2 / sum) : 0;
  };
  let most = 1e-6;
  for (const q of inside) most = Math.max(most, off(q[0], q[1]));
  return (u, v) => { const s = Math.min(1, off(u, v) / most); return dome * s * (SHEET_RISE - (SHEET_RISE - 1) * s); };
}

/** The sheet of the plate `pl` (figure-plate.js, buildPlatePose: its contour, its ends, its dome), as a function of (u, v).
 *  What stands on it (a cone's spike, a cut's dashes) and what is drawn of it (gl3-mesh.js) ask here alike. */
export function plateSheet(pl) {
  const inside = [];
  for (let i = 0; i < pl.contour.length; i += 4) for (const r of [0, 0.15, 0.3, 0.45, 0.6]) inside.push([r * pl.contour[i].u, r * pl.contour[i].v]);
  return sheetOf(mirrorLines(pl.contour, pl.horns), pl.dome, inside);
}

/** The mirrors of a plate as polylines for `sheetOf`, each run on along its sides of the ends: a few points of them are
 *  enough for a height (the ends' sides are nearly straight). And the mouths of its half funnels (∗∞|∗|∗), where the
 *  sheet comes down too: the funnel's own skirt starts flat there. */
export function mirrorLines(contour, horns) {
  const N = contour.length, after = new Map(horns.map((h) => [h.gap, h])), before = new Map(horns.map((h) => [(h.gap + 1) % N, h])), lines = [];
  for (let j = 0; j < N; j++) {
    const f = contour[j].halfFunnel;
    if (f === undefined || contour[(j + N - 1) % N].halfFunnel === f) continue;
    const run = [];
    let k = j;
    while (contour[k].halfFunnel === f && run.length < N) { run.push([contour[k].u, contour[k].v]); k = (k + 1) % N; }
    lines.push([run[0], [contour[k].u, contour[k].v]]);
  }
  // (every third point of the outline, and its corners. Without those the border cut each corner off, and the sheet stood up there as a little flag, a third of its height)
  const thin = (pts) => pts.filter((q, i) => i === pts.length - 1 || i % 3 === 0 || q.corner !== undefined).map((q) => [q.u, q.v]), few = (rows, to) => rows.filter((w, i) => i === rows.length - 1 || i === 3 || i % 8 === 0).map((w) => w[to]);
  let j0 = 0;
  while (j0 < N && contour[j0].mirror) j0++;
  if (j0 === N) return [thin(contour.concat(contour[0]))];
  for (let s = 1; s <= N;) {
    const from = (j0 + s) % N;
    if (!contour[from].mirror) { s++; continue; }
    let count = 0;
    while (count < N && contour[(from + count) % N].mirror) count++;
    const to = (from + count) % N, run = [];
    for (let k = 0; k <= count; k++) run.push(contour[(from + k) % N]);
    if (before.has(from)) lines.push(few(before.get(from).rows, 'b'));
    if (after.has(to)) lines.push(few(after.get(to).rows, 'a'));
    lines.push(thin(run));
    s += count;
  }
  return lines;
}
