// tc-over.js — what a generator does, drawn over the pattern ("Time + Color": the pointer on a generator's row).
//
// His words (Thu 10 Dec 2026): "Hovering over the generator should help me visualize what the generator is doing
// geometrically." What is drawn, since his note of Fri 11 Dec 2026 ("too noisy ... just highlight the mirror or the
// rotation generator"): the generator's own line or centre. Until then also the surface's own piece (the part of it
// nearer to the fluid's point p0 than to any copy of p0), a small mark in it that is not its own mirror image, the
// copy of both that the generator makes, and the way p0 goes to its copy. tcGenShapes still finds all of them.
// And since his note of Sat 12 Dec 2026, 21:50 ("I also want to highlight all the copies of the generators"), every
// copy of it, thinner and paler (tc-copies.js finds them): the same mirror wherever the surface repeats it, the same
// centre of a turn, with the tails its copy turns by.
//
// The shapes are found in the frame of the fluid's domain, as rows of points of the model (the plane, the sphere, the
// hyperboloid): tcGenShapes, pure. createTcOverlay puts them on a canvas over the picture.

import { mdot as mink } from './hyp.js';
import { apply3, mul3, invIso, flipsIso, moveOf, describeIso, cellOutline, dirichletCell, cellPoint, dot3, cross3, unit3, onH } from './tc-group.js';
import { createGenOmit } from './gen-omit.js';
import { markShape, marked, turnTails, arrowHeadPath, polylineArrowPlacements, markLocalRadius, hypArrowSpec, euclidArrowSpec } from './marks.js';
import { pictureDue } from './loop.js';
import { walkPlaces } from './clocks.js';
import { walkOf, fewCopies, copiesInView, figureOf, figureCopies, flatCopies, lineCurve, wallCurve, horoCurve, wayCurve, traceCurve } from './tc-copies.js';
import { riemannLineRadius } from './euclid-chart.js';
import { peirceLiftCurve, peirceVisibleTiles, peirceLiftNext, s2ToPeirce, PEIRCE_K, PEIRCE_TILE } from './sphere-chart.js';

/**
 * Active chart clip region for the Time + Color generator overlay canvas, in CSS px.
 * Ensures highlighted generator lines, copies, arrows, and partial turn marks stay inside
 * every bounded chart (`disc`, `klein`, `equi`, `log`, `area`, `soft`, `uhp`, `band`,
 * `globe`, `projdisc`, `lambert`, `proj`, `riemann`).
 */
export function overlayClipOf(kind, disc) {
  if (!disc) return { type: 'none' };
  if (kind === 'H') {
    const G = typeof disc.hypGeom === 'function' ? disc.hypGeom() : null;
    if (!G) return { type: 'none' };
    if (G.deep) return G.deep.mode === 2 ? { type: 'none' } : { type: 'deep', deep: G.deep, W: G.W, H: G.H };
    if (G.chartId === 1) return { type: 'rect', x: 0, y: 0, w: G.W, h: G.y0 };
    if (G.chartId === 4) {
      return G.upright
        ? { type: 'rect', x: G.xLeft, y: 0, w: G.xRight - G.xLeft, h: G.H }
        : { type: 'rect', x: 0, y: G.yTop, w: G.W, h: G.y0 - G.yTop };
    }
    return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx };
  }
  if (kind === 'S') {
    const G = typeof disc.sphereGeom === 'function' ? disc.sphereGeom() : null;
    if (G && (G.chartId === 0 || G.chartId === 3 || G.chartId === 4)) {
      return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx };
    }
    return { type: 'none' };
  }
  if (kind === 'E') {
    const G = typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
    if (G && (G.chartId === 1 || G.chartId === 2)) {
      return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx };
    }
    return { type: 'none' };
  }
  return { type: 'none' };
}

function applyOverlayClip(ctx, clip) {
  if (!clip || clip.type === 'none') return false;
  ctx.beginPath();
  if (clip.type === 'circle') {
    ctx.arc(clip.cx, clip.cy, clip.r, 0, TAU);
  } else if (clip.type === 'rect') {
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
  } else if (clip.type === 'deep') {
    const { nx, ny, h0Px, kap } = clip.deep;
    const span = Math.hypot(clip.W, clip.H) + 8;
    const hcx = 0.5 * clip.W + nx * h0Px, hcy = 0.5 * clip.H + ny * h0Px;
    const tx0 = ny, ty0 = -nx;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const s = -span + (2 * span * i) / steps;
      const eps = kap > 0 && clip.deep.mode !== 4 && Math.abs(kap * s) < 0.99
        ? (kap * s * s) / (1 + Math.sqrt(1 - kap * kap * s * s))
        : 0;
      const px = hcx + tx0 * s - nx * eps, py = hcy + ty0 * s - ny * eps;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.lineTo(hcx + tx0 * span - nx * span * 2, hcy + ty0 * span - ny * span * 2);
    ctx.lineTo(hcx - tx0 * span - nx * span * 2, hcy - ty0 * span - ny * span * 2);
    ctx.closePath();
  }
  ctx.clip();
  return true;
}

/**
 * Sample a spherical great circle or mirror wall arc into S^2 points, lift continuously
 * with `peirceLiftCurve`, and stamp across all visible Peirce tiles.
 */
export function stampPeirceOverlayCurve(ptsS2, closed, peirceG, tiles, W, H, pad = 40) {
  if (!ptsS2 || ptsS2.length < 2 || !peirceG || !tiles || !tiles.length) return null;
  const lifted = peirceLiftCurve(ptsS2, closed, false);
  if (!lifted || lifted.pts.length < 2) return null;
  const lpts = lifted.pts, nPts = lpts.length;
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (let i = 0; i < nPts; i++) {
    const u = lpts[i][0], v = lpts[i][1];
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  const { cx, cy, S, ox, oy } = peirceG;
  // Average screen px per unit spherical radian (matching traceCurve's `size` contract so copy fade ramps work accurately)
  let s2Len = 0;
  for (let i = 1; i < ptsS2.length; i++) s2Len += Math.acos(Math.max(-1, Math.min(1, dot3(ptsS2[i - 1], ptsS2[i]))));
  const avgStepRad = s2Len > 1e-6 ? s2Len / Math.max(1, nPts - 1) : 1;
  const rows = [];
  let long = 0, size = 0;
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti];
    if (lifted.evenOnly && !tile.even) continue;
    const mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE, sgn = tile.even ? 1 : -1;
    const x0 = cx + S * (mu + (sgn > 0 ? uMin : -uMax) + ox);
    const x1 = cx + S * (mu + (sgn > 0 ? uMax : -uMin) + ox);
    const y0 = cy - S * (nv + (sgn > 0 ? vMax : -vMin) + oy);
    const y1 = cy - S * (nv + (sgn > 0 ? vMin : -vMax) + oy);
    if (x1 < -pad || x0 > W + pad || y1 < -pad || y0 > H + pad) continue;
    const row = new Array(closed ? nPts + 1 : nPts);
    for (let i = 0; i < nPts; i++) {
      row[i] = [cx + S * (mu + sgn * lpts[i][0] + ox), cy - S * (nv + sgn * lpts[i][1] + oy)];
    }
    if (closed && lifted.kind === 'closed') {
      row[nPts] = [row[0][0], row[0][1]];
    } else if (closed) {
      row.length = nPts;
    }
    let tileLen = 0;
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1], b = row[i], dl = Math.hypot(b[0] - a[0], b[1] - a[1]);
      tileLen += dl;
      const inA = a[0] >= 0 && a[0] <= W && a[1] >= 0 && a[1] <= H;
      const inB = b[0] >= 0 && b[0] <= W && b[1] <= H;
      if (inA || inB) long += dl;
    }
    const tileScale = s2Len > 1e-6 ? tileLen / s2Len : avgStepRad;
    if (tileScale > size) size = tileScale;
    rows.push(row);
  }
  return rows.length ? { rows, long, size } : null;
}

function sampleSphereLinePts(n, steps = 96) {
  const u = unit3(Math.abs(n[0]) < 0.9 ? cross3(n, [1, 0, 0]) : cross3(n, [0, 1, 0]));
  const v = cross3(n, u), pts = new Array(steps);
  for (let k = 0; k < steps; k++) {
    const t = (TAU * k) / steps, c = Math.cos(t), s = Math.sin(t);
    pts[k] = [c * u[0] + s * v[0], c * u[1] + s * v[1], c * u[2] + s * v[2]];
  }
  return pts;
}

function sampleSphereWallPts(w) {
  if (!w) return null;
  if (w.type === 'seg') {
    const a = w.a, b = w.b, len = Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))), sinL = Math.sin(len);
    if (!(sinL > 1e-9)) return null;
    const N = Math.max(12, Math.ceil(len * 24)), pts = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const s = (len * k) / N, ka = Math.sin(len - s) / sinL, kb = Math.sin(s) / sinL;
      pts[k] = unit3([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]]);
    }
    return pts;
  }
  if (w.type === 'semi') {
    const a = w.a, m = w.m, N = 48, pts = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const s = (Math.PI * k) / N, c = Math.cos(s), sn = Math.sin(s);
      pts[k] = unit3([c * a[0] + sn * m[0], c * a[1] + sn * m[1], c * a[2] + sn * m[2]]);
    }
    return pts;
  }
  return null;
}

const TAU = 2 * Math.PI;
/** How large a turn's mark is drawn over the picture (the radius markShape takes, px): twice the pane's own marks, to be found on a busy picture. */
export const TURN_MARK_PX = 9.5;
/** Its copies: a line's width and a mark's radius (px; the generator's own line is 3 px), and how strong they are beside it. */
export const COPY_LINE_PX = 1.5, COPY_MARK_PX = 5.6, COPY_ALPHA = 0.62;
/** From 0 at `a` to 1 at `b`, smoothly: copies too small to tell apart are not drawn, and none comes or goes at once. */
const ramp = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The point a part `t` of the shortest way from a to b. */
function between(kind, a, b, t) {
  if (kind === 'E') return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
  if (kind === 'S') {
    const c = Math.max(-1, Math.min(1, dot3(a, b))), w = Math.acos(c), s = Math.sin(w);
    if (s < 1e-9) return a.slice();
    const ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
    return unit3([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]]);
  }
  const ch = Math.max(1, -mink(a, b)), D = Math.acosh(ch), sh = Math.sinh(D);
  if (sh < 1e-9) return a.slice();
  const ka = Math.sinh((1 - t) * D) / sh, kb = Math.sinh(t * D) / sh;
  return onH([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1]]);
}

/** How far two points of the model are apart. */
const gapOf = (kind, a, b) => (kind === 'E' ? Math.hypot(a[0] - b[0], a[1] - b[1]) : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) : Math.acosh(Math.max(1, -mink(a, b))));

/** A turn of the model about the point c by the angle `a`, as a function of points. */
function turnAbout(kind, c, a) {
  const cs = Math.cos(a), sn = Math.sin(a);
  if (kind === 'E') return (x) => { const dx = x[0] - c[0], dy = x[1] - c[1]; return [c[0] + cs * dx - sn * dy, c[1] + sn * dx + cs * dy, 1]; };
  if (kind === 'S') return (x) => { const k = dot3(c, x) * (1 - cs), w = cross3(c, x); return unit3([cs * x[0] + sn * w[0] + k * c[0], cs * x[1] + sn * w[1] + k * c[1], cs * x[2] + sn * w[2] + k * c[2]]); };
  // H: the centre is carried to the origin (a turn by −th, then a slide by −d along x), turned there, and carried back
  const r = Math.hypot(c[0], c[1]), th = Math.atan2(c[1], c[0]), d = Math.asinh(r);
  const c1 = Math.cos(th), s1 = Math.sin(th), ch = Math.cosh(d), sh = Math.sinh(d);
  const T = mul3([ch, 0, -sh, 0, 1, 0, -sh, 0, ch], [c1, s1, 0, -s1, c1, 0, 0, 0, 1]), Ti = invIso('H', T);
  const M = mul3(mul3(Ti, [cs, -sn, 0, sn, cs, 0, 0, 0, 1]), T);
  return (x) => onH(apply3(M, x));
}

/**
 * A line of the model as points along it. E: `axis` = { at, dir }; S: the unit normal of its great circle; H: the unit
 * normal n of { ⟨x, n⟩ = 0 }. `near`: the point the row is centred on (its foot on the line); `reach`: how far each way.
 */
function linePoints(kind, axis, near, reach, steps = 96) {
  const out = [];
  if (kind === 'E') {
    const u = axis.dir, s0 = (near[0] - axis.at[0]) * u[0] + (near[1] - axis.at[1]) * u[1];
    for (let k = 0; k <= steps; k++) { const s = s0 + reach * (2 * k / steps - 1); out.push([axis.at[0] + s * u[0], axis.at[1] + s * u[1], 1]); }
    return out;
  }
  if (kind === 'S') {
    const n = axis, u = unit3(Math.abs(n[0]) < 0.9 ? cross3(n, [1, 0, 0]) : cross3(n, [0, 1, 0])), v = cross3(n, u);
    for (let k = 0; k <= steps; k++) { const t = (TAU * k) / steps; out.push([Math.cos(t) * u[0] + Math.sin(t) * v[0], Math.cos(t) * u[1] + Math.sin(t) * v[1], Math.cos(t) * u[2] + Math.sin(t) * v[2]]); }
    return out;
  }
  const { c0, d } = footH(axis, near);
  for (let k = 0; k <= steps; k++) {
    const t = reach * (2 * k / steps - 1), ch = Math.cosh(t), sh = Math.sinh(t);
    out.push(onH([ch * c0[0] + sh * d[0], ch * c0[1] + sh * d[1]]));
  }
  return out;
}

/** H: the foot of the point x on the line with the unit normal n, and the line's unit direction there. */
function footH(n, x) {
  const k = mink(x, n), f = [x[0] - k * n[0], x[1] - k * n[1], x[2] - k * n[2]], l = Math.sqrt(Math.max(1e-300, -mink(f, f)));
  const c0 = [f[0] / l, f[1] / l, f[2] / l], w = cross3(c0, n), d = [w[0], w[1], -w[2]];
  const dl = Math.sqrt(Math.max(1e-300, mink(d, d)));
  return { c0, d: [d[0] / dl, d[1] / dl, d[2] / dl] };
}

/**
 * A motion in two steps: the part of it that a hand could make without lifting the piece off the surface (a turn
 * about a point, a slide along a line; `part(s)`, s from 0 to 1, is that much of it, a function of points), and then,
 * for a motion that turns the surface over, a mirror (`flips`). So a mirror is nothing and then itself; a glide is
 * its slide and then the mirror in its line.
 */
export function motionSteps(kind, M, p0) {
  const what = describeIso(kind, M), id = (x) => x.slice();
  let part = () => id, line = null, centre = null;
  if (what.type === 'turn' || what.type === 'roto') {
    centre = what.centre;
    // (on the sphere a turn has two centres: the one nearer to p0 is shown, and the turn is told about that one)
    let c = what.centre, a = what.angle;
    if (kind === 'S' && dot3(c, p0) < 0) { c = [-c[0], -c[1], -c[2]]; a = -a; }
    centre = c;
    part = (s) => turnAbout(kind, c, s * a);
    if (what.type === 'roto') line = { axis: c, near: p0 };                 // (and then the mirror in the great circle across its axis)
  } else if (what.type === 'slide' || what.type === 'glide') {
    if (kind === 'E') {
      const v = what.dir;
      part = (s) => (x) => [x[0] + s * v[0], x[1] + s * v[1], 1];
      const ax = what.type === 'slide' ? { at: [p0[0], p0[1]], dir: what.axis.dir } : what.axis;
      line = { axis: ax, near: p0, dir: [[ax.at[0], ax.at[1], 1], [ax.at[0] + v[0], ax.at[1] + v[1], 1]] };
    } else if (kind === 'H') {
      const n = what.axis, { c0 } = footH(n, p0), g0 = onH(apply3(M, c0)), L = what.length, sh = Math.sinh(L) || 1;
      // (the line's direction, the way the motion goes: c0 is carried along it by L)
      const d = [(g0[0] - Math.cosh(L) * c0[0]) / sh, (g0[1] - Math.cosh(L) * c0[1]) / sh, (g0[2] - Math.cosh(L) * c0[2]) / sh];
      part = (s) => {
        const ch = Math.cosh(s * L), shs = Math.sinh(s * L);
        return (x) => {
          const a = -mink(x, c0), b = mink(x, d), c = mink(x, n);
          return onH([a * (ch * c0[0] + shs * d[0]) + b * (shs * c0[0] + ch * d[0]) + c * n[0], a * (ch * c0[1] + shs * d[1]) + b * (shs * c0[1] + ch * d[1]) + c * n[1]]);
        };
      };
      line = { axis: n, near: p0, dir: [c0, g0] };
    }
  } else if (what.type === 'mirror') line = { axis: what.axis, near: p0 };
  return { what, part, flips: !!what.flip, line, centre };
}

/**
 * The mirror generator's own wall on the fundamental Dirichlet cell round p0:
 *   seg   bounded geodesic segment [a, b] between two finite corners
 *   ray   half-infinite geodesic starting at finite corner a in direction d
 *   semi  spherical 180-degree lune meridian from pole a through m to -a
 * Null when both ends are open/ideal (doubly-infinite line) or when M is not a wall of the cell.
 */
function mirrorWallOf(kind, p0, faces, M, axis) {
  if (!faces || !faces.length || !axis) return null;
  let faceIdx = faces.findIndex((F) => F.every((v, k) => Math.abs(v - M[k]) < 1e-5));
  if (faceIdx < 0) {
    const fl = flipsIso(kind, M);
    faceIdx = faces.findIndex((F) => flipsIso(kind, F) === fl && moveOf(kind, mul3(invIso(kind, F), M), p0) < 1e-5);
  }
  if (faceIdx < 0) return null;
  const cell = dirichletCell(kind, p0, faces);
  if (!cell) return null;
  const P = [], own = [];
  for (let i = 0; i < cell.poly.length; i++) {
    const j = (i + 1) % cell.poly.length;
    if (Math.hypot(cell.poly[j][0] - cell.poly[i][0], cell.poly[j][1] - cell.poly[i][1]) > 1e-9) {
      P.push(cell.poly[i]);
      own.push(cell.own[i]);
    }
  }
  const n = P.length;
  if (n < 3) return null;
  const isAtEdge = (v) => (kind === 'H' ? Math.hypot(v[0], v[1]) >= 0.99998 : Math.max(Math.abs(v[0]), Math.abs(v[1])) >= 999.9);
  for (let i = 0; i < n; i++) {
    if (own[i] !== faceIdx) continue;
    const j = (i + 1) % n;
    const openA = own[(i - 1 + n) % n] < 0 || isAtEdge(P[i]);
    const openB = own[j] < 0 || isAtEdge(P[j]);
    if (openA && openB) return null;
    if (!openA && !openB) {
      return { type: 'seg', a: cellPoint(kind, p0, cell, P[i]), b: cellPoint(kind, p0, cell, P[j]) };
    }
    const finIdx = openA ? j : i, infIdx = openA ? i : j;
    const a = cellPoint(kind, p0, cell, P[finIdx]);
    if (kind === 'S') {
      const k = dot3(p0, axis);
      const m = unit3([p0[0] - k * axis[0], p0[1] - k * axis[1], p0[2] - k * axis[2]]);
      return { type: 'semi', a, m, b: [-a[0], -a[1], -a[2]] };
    }
    if (kind === 'E') {
      const dx = P[infIdx][0] - P[finIdx][0], dy = P[infIdx][1] - P[finIdx][1], dl = Math.hypot(dx, dy) || 1;
      return { type: 'ray', a, d: [dx / dl, dy / dl, 0] };
    }
    const bFar = cellPoint(kind, p0, cell, P[infIdx]);
    const k = -mink(a, bFar);
    const t = [bFar[0] - k * a[0], bFar[1] - k * a[1], bFar[2] - k * a[2]];
    const tl = Math.sqrt(Math.max(1e-300, mink(t, t)));
    return { type: 'ray', a, d: [t[0] / tl, t[1] / tl, t[2] / tl] };
  }
  return null;
}

/**
 * The shapes that show the generator M of the surface whose piece round p0 has the walls `faces` (matrices):
 *   home, image   the piece and its copy (closed rows of points)
 *   flag, flagImage   the mark in each (three points)
 *   line          the generator's own line: a mirror's, a slide's or a glide's, or null; `dashed` for a glide's. `axis`:
 *                 the line itself (E: { at, dir }; S, H: its unit normal), which is what is drawn (tc-copies.js): the
 *                 row of points is as long as the piece, and an open piece has no length
 *   wall          the mirror's own wall segment/ray/semicircle on the fundamental piece (null for non-mirrors or full lines)
 *   centre        a turn's centre, or null
 *   path          the way p0 goes while the piece is turned or slid (a row of points; a single point for a mirror)
 *   hop           then, for a motion that turns the surface over, the straight way across the mirror to its copy
 *   what          describeIso's account of it
 * Null if the piece has no outline.
 */
export function tcGenShapes(kind, p0, faces, M) {
  const cell = cellOutline(kind, p0, faces, 10);
  if (!cell) return null;
  const st = motionSteps(kind, M, p0), fix = kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1];
  const g = (x) => fix(apply3(M, x));
  const path = [];
  const steps = st.what.type === 'mirror' ? 0 : 28;
  for (let k = 0; k <= steps; k++) path.push(st.part(steps ? k / steps : 0)(p0));
  const end = path[path.length - 1], to = g(p0);
  let hop = null;
  if (st.flips) { hop = []; for (let k = 0; k <= 16; k++) hop.push(between(kind, end, to, k / 16)); }
  const far = kind === 'E' ? 40 * Math.max(1e-9, Math.hypot(to[0] - p0[0], to[1] - p0[1]), ...cell.corners.map((c) => Math.hypot(c[0] - p0[0], c[1] - p0[1]))) : 7;
  const wall = st.what.type === 'mirror' && st.line ? mirrorWallOf(kind, p0, faces, M, st.line.axis) : null;
  return {
    what: st.what, home: cell.pts, image: cell.pts.map(g), flag: cell.flag, flagImage: cell.flag.map(g),
    line: st.line ? linePoints(kind, st.line.axis, st.line.near, far) : null, axis: st.line ? st.line.axis : null, axisDir: st.line && st.line.dir ? st.line.dir : null, wall, dashed: st.what.type === 'glide' || st.what.type === 'roto',
    centre: st.centre ? fix(st.centre) : null, path, hop, to,
    // (a turn: a point near its centre and where a quarter of the turn takes it. On the screen the two tell which
    // way the generator turns, wherever p0 and its copy are, and whichever of a sphere's two centres is shown.)
    near: st.centre && (st.what.type === 'turn' || st.what.type === 'roto') ? (() => { const q = between(kind, fix(st.centre), p0, 0.12); return [q, st.part(0.25)(q)]; })() : null,
  };
}

/**
 * The overlay. deps: { canvas, getModel(), getDomain() (the fluid's), getGroup() (tcGroup of the surface: kind, p0,
 * faces), getDisc() (toScreen), picToDom(model, domain), ink() → { home, image, halo } colours }.
 * show(M) draws the generator M (a matrix in the frame of the fluid's domain) until hide().
 */
export function createTcOverlay(deps) {
  const canvas = deps.canvas;
  if (!canvas || typeof canvas.getContext !== 'function') return { show() {}, hide() {}, isOn: () => false, carry: () => null, omitFilter: () => null, state: () => ({ on: false }) };
  const ctx = canvas.getContext('2d');
  let shown = null, raf = 0, last = null, t0 = 0, drawnKey = '', omitCache = null;
  const MOST = 900;                      // (how many copies of the piece are walked to, at the most)

  /** The symmetry (one that costs nothing) that brings the surface's own piece nearest the middle of the view. */
  function homeMotion(kind, d, grp, P, m) {
    if (kind === 'E') {
      const V = m.st.view, det = V[0] * V[4] - V[1] * V[3];
      if (!(Math.abs(det) > 1e-12) || !d.inv || d.rosette) return null;
      // (the middle of the picture, in the plane's own coordinates)
      const cx = (-V[4] * V[2] + V[1] * V[5]) / det, cy = (V[3] * V[2] - V[0] * V[5]) / det;
      const dx = cx - grp.p0[0], dy = cy - grp.p0[1];
      const i = Math.round(d.inv[0] * dx + d.inv[1] * dy), j = d.frieze ? 0 : Math.round(d.inv[2] * dx + d.inv[3] * dy);
      return [1, 0, i * d.e1[0] + j * d.e2[0], 0, 1, i * d.e1[1] + j * d.e2[1], 0, 0, 1];
    }
    if (kind === 'S') {
      const V = P.view, c = [V[6], V[7], V[8]];           // (the point of the sphere in the middle of the globe)
      let best = null, bd = -2;
      for (const k of d.group || []) { const q = apply3(k, grp.p0), v = dot3(q, c); if (v > bd) { bd = v; best = k; } }
      return best ? Array.from(best) : null;
    }
    return null;
  }

  /**
   * The maps the drawing uses between the frame of the fluid's domain and the canvas, in css pixels: `at` (a point of
   * the model to the canvas; null where the chart does not show it), `back` (the other way; null off the chart), and
   * `far` (how far a point of the canvas is from the middle of the picture, in the model's measure: on the hyperbolic
   * plane, and on a globe, where it is the angle from the point that faces the eye; 0 on the plane).
   */
  function mapsOf(m, d, grp, disc) {
    const kind = grp.kind, P = deps.picToDom(m, d);
    if (!P) return null;
    const h = homeMotion(kind, d, grp, P, m), hi = h ? invIso(kind, h) : null;
    let toPic, fromPic;
    if (kind === 'H') {
      // (the generators are told in the frame of the surface's own piece, the picture in that of the fluid's, which may
      // have a middle of its own: fluid-domain.js, openDomainH)
      const M = d.mid ? mul3(d.midInv, P.M) : P.M, Pi = invIso('H', M);
      toPic = (x) => onH(apply3(Pi, x)); fromPic = (q) => onH(apply3(M, q));
    }
    else if (kind === 'E') { const V = m.st.view, Vi = invIso('E', V); toPic = (x) => apply3(V, x); fromPic = (q) => apply3(Vi, q); }
    else { const V = P.view, Vi = invIso('S', V); toPic = (x) => apply3(V, x); fromPic = (q) => apply3(Vi, q); }
    const pic = (s) => { const pt = disc.toPoint(s[0], s[1]); return pt && pt.p && Number.isFinite(pt.p[0]) && Number.isFinite(pt.p[1]) && Number.isFinite(pt.p[2]) ? pt.p : null; };
    // (of Riemann's sphere over a flat surface the pane's map gives the far side too: nothing is drawn through the ball)
    const ball = kind === 'E' && disc.euclidChart === 'riemann' && typeof disc.unitAt === 'function';
    const mid = fromPic([0, 0, 1]), globe = ball && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
    const reach = typeof disc.radius === 'function' ? disc.radius() : kind === 'E' ? 40 : 7;
    const lineReach = globe && globe.subtype === 'wallpaper' ? riemannLineRadius(globe) : reach;
    const toPicModel = (x) => toPic(kind === 'H' ? onH(h ? apply3(h, x) : x) : h ? apply3(h, x) : x);
    return {
      at: (x) => { const q = toPicModel(x); return ball && !(disc.unitAt(q) < 1e9) ? null : disc.toScreen(q); },
      toPic: toPicModel,
      /** The point of the model in the middle of the chart (E, H), and how far from it the picture shows anything. */
      mid: hi ? apply3(hi, mid) : mid,
      reach,
      lineReach,
      globe,
      // (the projective disc and Riemann's sphere show the plane to its end; the chart of a rosette's radii has none of its centre)
      long: kind === 'E' && (disc.euclidChart === 'riemann' || disc.euclidChart === 'proj'),
      plane: kind !== 'E' || !disc.euclidChart || disc.euclidChart === 'plane',
      // (the circle the ball ends at: whatever part of the plane is turned to the eye, the middle of the window is on it)
      limb: globe ? { cx: globe.cx, cy: globe.cy, R: globe.Rpx } : null,
      back: (s) => { const q = pic(s); if (!q) return null; const x = fromPic(q); return hi ? apply3(hi, x) : x; },
      far: (s) => {
        if (kind === 'E') return 0;
        const q = pic(s);
        if (!q) return Infinity;
        return kind === 'H' ? Math.acosh(Math.max(1, q[2])) : ((disc.sphereChart === 'globe' || disc.sphereChart === 'projdisc') ? Math.acos(Math.max(-1, Math.min(1, q[2]))) : 0);
      },
    };
  }

  /**
   * Where the generator that is drawn carries points of the canvas (css pixels; tools/tc-period.mjs measures the
   * film's symmetry with it). Null for a point the chart does not show, whose copy it does not show, or (the
   * hyperbolic plane, a globe) that lies, or whose copy lies, farther than `reach` from the middle of the picture.
   */
  function carry(pts, reach = Infinity) {
    const m = deps.getModel(), d = deps.getDomain(), grp = deps.getGroup(), disc = deps.getDisc();
    if (!shown || !Array.isArray(pts) || !m || !d || !grp || !disc || d.kind !== grp.kind || m.kind !== grp.kind) return null;
    const mp = mapsOf(m, d, grp, disc);
    if (!mp) return null;
    const kind = grp.kind, fix = kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1];
    return pts.map((s) => {
      if (!s || !(mp.far(s) <= reach)) return null;
      const x = mp.back(s);
      if (!x) return null;
      const y = mp.at(fix(apply3(shown.M, fix(x))));
      return y && mp.far(y) <= reach ? [y[0], y[1]] : null;
    });
  }

  /** What tells one view from the next: the canvas, and where three points of the surface's piece stand on it. */
  function viewKey(mp, grp, disc, W, H, dpr) {
    const set = walkOf(grp), pts = [set.p0, ...set.arms, mp.mid].map((x) => { const q = mp.at(x); return q ? q[0].toFixed(2) + ',' + q[1].toFixed(2) : '-'; });
    const rv = disc.euclidChart === 'riemann' && Array.isArray(disc.riemannView) ? disc.riemannView.map((v) => v.toFixed(3)).join(',') : '';
    const pG = grp.kind === 'S' && disc.sphereChart === 'peirce' && typeof disc.sphereGeom === 'function' ? disc.sphereGeom() : null;
    const pv = pG ? `${pG.ox.toFixed(4)},${pG.oy.toFixed(4)},${pG.S.toFixed(2)}` : '';
    const hG = grp.kind === 'H' && typeof disc.hypGeom === 'function' ? disc.hypGeom() : null;
    const hv = hG && hG.rk >= 0 ? `${hG.rk}:${hG.ra.toFixed(4)}` : '';
    return [W, H, dpr, disc.chart, disc.sphereChart, disc.euclidChart, disc.zoom, rv, pv, hv, ...pts].join('|');
  }

  /**
   * The generator's copies in the picture. They are looked for anew when the picture has moved by a good part of a
   * step or grown by a tenth, not at every frame of a drag: each stands at its place of the surface meanwhile.
   */
  function copiesFor(grp, mp, disc, W, H) {
    const fig = shown.fig, set = walkOf(grp), kind = grp.kind, few = fewCopies(grp);
    const stepPx = (x, s) => {
      if (!s) return 0;
      const d = kind === 'E' ? [x[0] + 0.1 * set.step, x[1], 1] : kind === 'H' ? between('H', x, gone(x), Math.min(1, 0.1 * set.step)) : between('S', x, goneS(x), Math.min(1, 0.1 * set.step));
      const e = mp.at(d);
      return e ? 10 * Math.hypot(e[0] - s[0], e[1] - s[1]) : 0;
    };
    const was = shown.copies;
    const sameReach = !mp.globe || (was && Math.abs((was.lineReach || 0) - mp.lineReach) <= 0.1 * mp.lineReach);
    if (was && was.grp === grp && was.W === W && was.H === H && was.chart === disc.euclidChart + '|' + disc.chart && sameReach) {
      if (few) return was;
      const s = mp.at(was.mid), px = s ? stepPx(was.mid, s) : 0;
      if (s && Math.hypot(s[0] - was.at[0], s[1] - was.at[1]) < 0.3 * was.px && px > 0.9 * was.px && px < 1.1 * was.px) return was;
    }
    const pv = typeof disc.paintView === 'function' ? disc.paintView() : null;
    const midX = pv ? pv.cx : W / 2, midY = pv ? pv.cy : H / 2;
    const mid = kind === 'S' ? grp.p0 : ((mp.plane || mp.limb) && mp.back([midX, midY])) || mp.mid, at = mp.at(mid) || [midX, midY];
    // (the lines of the plane are told outright, farther out than the picture shows; everything else by the walk)
    const flatReach = mp.globe ? mp.lineReach + set.step : mp.reach * 1.3 + set.step;
    const flat = fig.line && !fig.wall && kind === 'E' ? flatCopies(grp, fig.line, mp.mid, flatReach, fig.lineDir) : [];
    const walked = fig.centre || fig.way || fig.horo || fig.wall || (fig.line && kind !== 'E');
    const from = mp.limb ? walkPlaces(W, H, mp.limb).map(mp.back).filter(Boolean) : mid;
    const most = fig.wall && kind === 'E' && !mp.globe && disc.euclidChart !== 'ring' ? 2400 : MOST;
    const list = walked ? copiesInView(grp, mp.at, W, H, from, most) : [], found = figureCopies(grp, fig, list);
    const own = fig.line && !fig.wall && kind === 'E' ? fig.line : null;
    for (const l of flat) {
      if (!own || Math.hypot(l.n[0] - own.n[0], l.n[1] - own.n[1]) > 1e-6 || Math.abs(l.c - own.c) > 1e-6 * set.scale) {
        found.lines.push(l);
        found.lineDirs.push(l.dir || null);
      }
    }
    return (shown.copies = { grp, W, H, chart: disc.euclidChart + '|' + disc.chart, mid, at, lineReach: mp.lineReach, px: stepPx(mid, at), least: list.cut ? list.least : 0, ...found });
  }
  /** A point of the hyperbolic plane one unit from x (any way). */
  const gone = (x) => { const p = onH(x), l = Math.hypot(p[0], p[1]), u = l > 1e-9 ? [-p[1] / l, p[0] / l, 0] : [1, 0, 0], c = Math.cosh(1), k = Math.sinh(1); return onH([c * p[0] + k * u[0], c * p[1] + k * u[1]]); };
  /** A point on S^2 orthogonal to x. */
  const goneS = (x) => { const ref = Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; return unit3(cross3(x, ref)); };

  function draw(now) {
    const m = deps.getModel(), d = deps.getDomain(), grp = deps.getGroup(), disc = deps.getDisc();
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    const blank = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); last = null; drawnKey = ''; };
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); drawnKey = ''; }
    if (!shown || !m || !d || !grp || !disc || d.kind !== grp.kind || m.kind !== grp.kind) { blank(); return; }
    const kind = grp.kind;
    if (!shown.shapes || shown.grp !== grp) {
      shown.shapes = tcGenShapes(kind, grp.p0, grp.faces, shown.M); shown.grp = grp; shown.copies = null; drawnKey = '';
      shown.fig = shown.shapes ? figureOf(kind, grp.p0, shown.M, shown.shapes) : null;
    }
    const shapes = shown.shapes, fig = shown.fig, mp = shapes ? mapsOf(m, d, grp, disc) : null;
    if (!mp) { blank(); return; }
    // (the picture under it moves by itself; this one is drawn again only where the view has changed)
    const key = viewKey(mp, grp, disc, W, H, dpr);
    if (key === drawnKey) return;
    drawnKey = key;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const clip = overlayClipOf(kind, disc);
    ctx.save();
    applyOverlayClip(ctx, clip);
    try {
    const at = mp.at, ink = deps.ink ? deps.ink() : { home: '#ffffff', image: '#ffd640', halo: 'rgba(0,0,0,0.6)' };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);
    const peirceG = kind === 'S' && disc.sphereChart === 'peirce' && typeof disc.sphereGeom === 'function' ? disc.sphereGeom() : null;
    const peirceTiles = peirceG ? peirceVisibleTiles(peirceG, 2.4 * PEIRCE_K) : null;
    const trace = (curve) => (curve ? traceCurve(curve, at, W, H) : null);
    const reachE = mp.globe ? mp.lineReach : mp.reach;
    const lineOf = (l, dir = null) => {
      if (peirceG) {
        const pts = sampleSphereLinePts(l, 96).map(mp.toPic);
        return stampPeirceOverlayCurve(pts, true, peirceG, peirceTiles, W, H);
      }
      return trace(lineCurve(kind, l, mp.mid, kind === 'H' ? mp.reach + 1.5 : reachE, mp.long, dir));
    };
    const wallOf = (w) => {
      if (peirceG) {
        const raw = sampleSphereWallPts(w);
        return raw ? stampPeirceOverlayCurve(raw.map(mp.toPic), false, peirceG, peirceTiles, W, H) : null;
      }
      return trace(wallCurve(kind, w, mp.mid, kind === 'H' ? mp.reach + 1.5 : reachE, mp.long));
    };
    const anchoredLineArrows = (l, dir, spacingPx) => {
      if (!dir || (kind !== 'E' && kind !== 'H')) return null;
      const out = [];
      if (kind === 'E') {
        const eG = typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
        const z = Math.max(1e-6, disc.zoom || 1);
        const scBase = (eG && eG.scaleE ? eG.scaleE : 100) / z;
        const period = euclidArrowSpec(scBase, spacingPx).periodE;
        const dx0 = dir[1][0] - dir[0][0], dy0 = dir[1][1] - dir[0][1];
        const l0 = Math.hypot(dx0, dy0) || 1, ux = dx0 / l0, uy = dy0 / l0;
        const sMid = (mp.mid[0] - dir[0][0]) * ux + (mp.mid[1] - dir[0][1]) * uy;
        const span = reachE * 1.4, k0 = Math.ceil((sMid - span) / period), k1 = Math.floor((sMid + span) / period);
        const stepK = k1 - k0 + 1 > 96 ? (1 << Math.ceil(Math.log2((k1 - k0 + 1) / 96))) : 1;
        for (let k = stepK > 1 ? Math.ceil(k0 / stepK) * stepK : k0; k <= k1; k += stepK) {
          const s = k * period, q = [dir[0][0] + ux * s, dir[0][1] + uy * s, 1];
          const p = at(q);
          if (!p || p[0] < -16 || p[0] > W + 16 || p[1] < -16 || p[1] > H + 16) continue;
          const pA = at([q[0] - ux * 1e-3, q[1] - uy * 1e-3, 1]), pB = at([q[0] + ux * 1e-3, q[1] + uy * 1e-3, 1]);
          if (!pA || !pB) continue;
          const vx = pB[0] - pA[0], vy = pB[1] - pA[1], vl = Math.hypot(vx, vy);
          if (vl > 1e-6) out.push({ x: p[0], y: p[1], ux: vx / vl, uy: vy / vl });
        }
        return out;
      }
      const hG = typeof disc.hypGeom === 'function' ? disc.hypGeom() : null;
      const baseHyp = hG ? (hG.chartId === 1 || hG.chartId === 4 ? (hG.SBase || hG.S || 200) : hG.chartId === 2 ? (hG.RpxBase || hG.Rpx || 200) : hG.chartId === 5 ? (((hG.RpxBase || hG.Rpx || 200) * (hG.originScale || 0)) / Math.max(1e-9, hG.Rpx || 1) || 200) : 0.5 * (hG.RpxBase || hG.Rpx || 200)) : 200;
      const period = hypArrowSpec(baseHyp, 0, spacingPx).periodH;
      const q0 = onH(dir[0]), q1 = onH(dir[1]);
      const kN = mink(q0, l), f0 = [q0[0] - kN * l[0], q0[1] - kN * l[1], q0[2] - kN * l[2]];
      const fLen = Math.sqrt(Math.max(1e-300, -mink(f0, f0)));
      const c0 = [f0[0] / fLen, f0[1] / fLen, f0[2] / fLen];
      const w0 = cross3(c0, l), d0 = [w0[0], w0[1], -w0[2]], dLen = Math.sqrt(Math.max(1e-300, mink(d0, d0)));
      const d = [d0[0] / dLen, d0[1] / dLen, d0[2] / dLen];
      const sgn = mink(q1, d) < mink(q0, d) ? -1 : 1;
      const sMid = Math.asinh(mink(mp.mid, d));
      const span = mp.reach + 1.5, k0 = Math.ceil((sMid - span) / period), k1 = Math.floor((sMid + span) / period);
      const stepK = k1 - k0 + 1 > 96 ? (1 << Math.ceil(Math.log2((k1 - k0 + 1) / 96))) : 1;
      const ptH = (s) => { const ch = Math.cosh(s), sh = Math.sinh(s); return onH([ch * c0[0] + sh * d[0], ch * c0[1] + sh * d[1]]); };
      for (let k = stepK > 1 ? Math.ceil(k0 / stepK) * stepK : k0; k <= k1; k += stepK) {
        const s = k * period, p = at(ptH(s));
        if (!p || p[0] < -16 || p[0] > W + 16 || p[1] < -16 || p[1] > H + 16) continue;
        const pA = at(ptH(s - 1e-3)), pB = at(ptH(s + 1e-3));
        if (!pA || !pB) continue;
        const vx = sgn * (pB[0] - pA[0]), vy = sgn * (pB[1] - pA[1]), vl = Math.hypot(vx, vy);
        if (vl > 1e-6) out.push({ x: p[0], y: p[1], ux: vx / vl, uy: vy / vl });
      }
      return out;
    };
    const drawArrowList = (list, alpha, size, edge) => {
      if (!list || !list.length) return;
      const a = Math.ceil(8 * alpha) / 8;
      if (!(a > 0)) return;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = a;
      arrows += list.length;
      ctx.strokeStyle = ink.halo; ctx.lineWidth = edge; ctx.fillStyle = ink.image;
      if (typeof Path2D === 'function') {
        const p = new Path2D();
        for (const pl of list) arrowHeadPath(p, pl.x, pl.y, pl.ux, pl.uy, size);
        ctx.stroke(p); ctx.fill(p);
      } else {
        ctx.beginPath();
        for (const pl of list) arrowHeadPath(ctx, pl.x, pl.y, pl.ux, pl.uy, size);
        ctx.stroke(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    /** Rows of points stroked, under them a dark edge: `sets` = [{ rows, alpha }…], the edges of all of them first. */
    const stroke = (sets, width, edge, dash) => {
      const by = new Map();
      for (const t of sets) { const a = Math.ceil(8 * t.alpha) / 8; if (!(a > 0)) continue; if (!by.has(a)) by.set(a, []); by.get(a).push(...t.rows); }
      for (const [color, w, line] of [[ink.halo, width + edge, []], [ink.image, width, dash || []]]) {
        ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(line);
        for (const [a, rows] of by) {
          ctx.globalAlpha = a;
          ctx.beginPath();
          for (const r of rows) { ctx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); }
          ctx.stroke();
        }
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    };
    let arrows = 0;
    const arrowheads = (sets, size, edge, opts = {}, avoid = null) => {
      const by = new Map();
      for (const t of sets) {
        const a = Math.ceil(8 * t.alpha) / 8;
        if (!(a > 0)) continue;
        for (const row of t.rows) {
          const placed = polylineArrowPlacements(row, opts);
          for (const pl of placed) {
            if (avoid && avoid.some((q) => q && Math.hypot(pl.x - q[0], pl.y - q[1]) < 10)) continue;
            if (!by.has(a)) by.set(a, []);
            by.get(a).push(pl);
          }
        }
      }
      if (!by.size) return;
      ctx.lineJoin = 'round';
      for (const [a, list] of by) {
        ctx.globalAlpha = a;
        arrows += list.length;
        ctx.strokeStyle = ink.halo; ctx.lineWidth = edge; ctx.fillStyle = ink.image;
        if (typeof Path2D === 'function') {
          const p = new Path2D();
          for (const pl of list) arrowHeadPath(p, pl.x, pl.y, pl.ux, pl.uy, size);
          ctx.stroke(p);
          ctx.fill(p);
        } else {
          ctx.beginPath();
          for (const pl of list) arrowHeadPath(ctx, pl.x, pl.y, pl.ux, pl.uy, size);
          ctx.stroke();
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    // A turn's centre is marked as crystallographers mark a point of its order (a lens, a triangle, a diamond,
    // a hexagon: marks.js, the pane's own marks), with tails that point the way the generator turns: the screw
    // axes' pinwheels of the International Tables, as his catalogue of polar groups draws them. His notes of
    // Fri 11 Dec 2026: 15:37, "use the crystallographic symbol which shows the direction of rotation because
    // I'm doing everything cyclically ... look at my polar groups catalog"; 18:26, "the four-fold rotation is
    // just a yellow dot with a circle ... the symbols should indicate direction". (Until then: a dot in a ring.)
    // A half turn goes neither way: a lens, no tails.
    const n = fig.order, ang = -Math.PI / 2;
    const marksAt = (centre, near, R, alpha = 1) => {
      if (peirceG) {
        const p = mp.toPic(centre);
        const Z = s2ToPeirce(p, [0, 0]);
        const onBranch = (p[1] * p[1] + p[2] * p[2]) * (p[0] * p[0] + p[2] * p[2]) < 1e-4;
        let sense = 0;
        if (near && n >= 3) {
          const za = peirceLiftNext(Z, mp.toPic(near[0])), zb = peirceLiftNext(Z, mp.toPic(near[1]));
          const z = (za[0] - Z[0]) * (-(zb[1] - Z[1])) - (-(za[1] - Z[1])) * (zb[0] - Z[0]);
          sense = z < 0 ? 1 : z > 0 ? -1 : 0;
        }
        const out = [];
        for (let ti = 0; ti < peirceTiles.length; ti++) {
          const tile = peirceTiles[ti];
          if (onBranch && !tile.even) continue;
          const mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE, sgn = tile.even ? 1 : -1;
          const sx = peirceG.cx + peirceG.S * (mu + sgn * Z[0] + peirceG.ox);
          const sy = peirceG.cy - peirceG.S * (nv + sgn * Z[1] + peirceG.oy);
          if (!(sx > -20 && sx < W + 20 && sy > -20 && sy < H + 20)) continue;
          out.push({ x: sx, y: sy, R, sense, tails: turnTails(n, sx, sy, R, ang, sense), alpha });
        }
        return out;
      }
      const c = at(centre);
      if (!c || !(c[0] > -20 && c[0] < W + 20 && c[1] > -20 && c[1] < H + 20)) return [];
      const a = near ? at(near[0]) : null, b = near ? at(near[1]) : null;
      let sense = 0;
      if (a && b && n >= 3) { const z = (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0]); sense = z < 0 ? 1 : z > 0 ? -1 : 0; }
      return [{ x: c[0], y: c[1], R, sense, tails: turnTails(n, c[0], c[1], R, ang, sense), alpha }];
    };
    const marks = (list, edge) => {
      const core = (k) => { ctx.beginPath(); if (marked(n)) markShape(ctx, n, k.x, k.y, k.R, ang); else { const r = k.R * 5 / TURN_MARK_PX; ctx.moveTo(k.x + r, k.y); ctx.arc(k.x, k.y, r, 0, TAU); } };
      const tail = (q) => { ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); };
      // (the dark edge under all of them, then the marks: each part filled by itself, so that no two cancel)
      ctx.strokeStyle = ink.halo; ctx.lineWidth = edge; ctx.fillStyle = ink.image;
      for (const k of list) { ctx.globalAlpha = k.alpha; core(k); ctx.stroke(); for (const q of k.tails) { tail(q); ctx.stroke(); } }
      for (const k of list) { ctx.globalAlpha = k.alpha; core(k); ctx.fill(); for (const q of k.tails) { tail(q); ctx.fill(); } }
      ctx.globalAlpha = 1;
    };
    const dot = (x, r, alpha = 1) => { const c = at(x); if (!c) return; ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(c[0], c[1], r + 2, 0, TAU); ctx.fillStyle = ink.halo; ctx.fill(); ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, TAU); ctx.fillStyle = ink.image; ctx.fill(); ctx.globalAlpha = 1; };

    // -- the copies, under the generator itself
    const set = walkOf(grp), tally = { lines: 0, marks: 0, ways: 0, horos: 0 };
    const wantArrows = fig.type === 'slide' || fig.type === 'limit' || fig.type === 'glide';
    if (set.walls.length) {
      const c = copiesFor(grp, mp, disc, W, H), sets = [], arrowSets = [];
      const add = (t, px, what, oriented = false) => {
        const alpha = t && t.long > 0 ? COPY_ALPHA * ramp(px, 4, 13) : 0;
        if (alpha > 0.02) {
          sets.push({ rows: t.rows, alpha });
          if (oriented) arrowSets.push({ rows: t.rows, alpha });
          tally[what]++;
        }
      };
      const addGlobeLine = (t, gap, oriented) => {
        if (!t || !(t.long > 0)) return;
        const { cx, cy, Rpx, stereoR, riemannView: Rv } = mp.globe;
        const invR = 1 / Math.max(1, Rpx), base = (Rpx / Math.max(1e-6, stereoR)) * gap;
        const stepAt = (sx, sy) => {
          const ux = (sx - cx) * invR, uy = -(sy - cy) * invR, r2 = ux * ux + uy * uy;
          if (r2 > 1.02) return 0;
          const sz = Math.sqrt(Math.max(0, 1 - r2));
          const qz = Rv[2] * ux + Rv[5] * uy + Rv[8] * sz;
          return base * Math.max(0, 1 + qz);
        };
        const bins = [[], [], [], []], mults = [0.07, 0.22, 0.55, 1.0], aRows = [];
        for (const row of t.rows) {
          if (row.length < 2) continue;
          const active = [null, null, null, null];
          let aCur = null;
          for (let i = 0; i < row.length - 1; i++) {
            let a = row[i], b = row[i + 1];
            let sa = stepAt(a[0], a[1]), sb = stepAt(b[0], b[1]);
            if (sa < 1.5 && sb < 1.5) {
              active[0] = active[1] = active[2] = active[3] = null; aCur = null;
              continue;
            }
            if (sa < 1.5 || sb < 1.5) {
              const t = (1.5 - sa) / (sb - sa);
              const cut = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
              if (sa < 1.5) { a = cut; sa = 1.5; active[0] = active[1] = active[2] = active[3] = null; }
              else { b = cut; sb = 1.5; }
            }
            const sp = 0.5 * (sa + sb);
            const bi = sp >= 12 ? 3 : sp >= 6.0 ? 2 : sp >= 3.0 ? 1 : 0;
            for (let k = 0; k < 4; k++) if (k !== bi) active[k] = null;
            if (!active[bi]) { active[bi] = [a, b]; bins[bi].push(active[bi]); }
            else active[bi].push(b);
            if (oriented && sp >= 14) {
              if (!aCur) { aCur = [a, b]; aRows.push(aCur); }
              else aCur.push(b);
            } else aCur = null;
          }
        }
        let any = false;
        for (let bi = 0; bi < 4; bi++) if (bins[bi].length) { sets.push({ rows: bins[bi], alpha: COPY_ALPHA * mults[bi] }); any = true; }
        if (oriented && aRows.length) arrowSets.push({ rows: aRows, alpha: COPY_ALPHA });
        if (any) tally.lines++;
      };
      const anchoredCopyArrows = [];
      if (fig.wall) {
        for (const w of c.walls || []) {
          const t = wallOf(w);
          if (t) add(t, t.size > 0 ? set.step * t.size : (t.long > 13 ? 13 : t.long), 'lines');
        }
      } else {
        for (let i = 0; i < c.lines.length; i++) {
          const l = c.lines[i], dir = c.lineDirs ? c.lineDirs[i] : null, t = lineOf(l, dir);
          if (t && mp.globe && l.gap > 0) addGlobeLine(t, l.gap, wantArrows && !!dir);
          else if (t) {
            const useAnchored = wantArrows && !!dir && (kind === 'E' || kind === 'H');
            add(t, (kind === 'E' ? l.gap || 1e9 : set.step) * t.size, 'lines', wantArrows && !!dir && !useAnchored);
            if (useAnchored) {
              const px = (kind === 'E' ? l.gap || 1e9 : set.step) * t.size;
              const alpha = t.long > 0 ? COPY_ALPHA * ramp(px, 4, 13) : 0;
              if (alpha > 0.02) anchoredCopyArrows.push({ list: anchoredLineArrows(l, dir, 92), alpha });
            }
          }
        }
      }
      for (const h of c.horos) { const t = trace(horoCurve(fig.horo, h.C)); add(t, t.long / 3, 'horos', true); }
      for (const w of c.ways) { const t = trace(wayCurve(w)); add(t, t.long, 'ways', true); }
      stroke(sets, COPY_LINE_PX, 2, fig.dashed ? [6, 5] : null);
      if (arrowSets.length) arrowheads(arrowSets, 6.5, 2.0, { spacing: 92, minLen: 16, edgeMargin: 12 });
      for (const ac of anchoredCopyArrows) drawArrowList(ac.list, ac.alpha, 6.5, 2.0);
      // (marks closer together than this would cover the picture: the more of them, the smaller and the paler)
      const list = [], crowd = Math.max(mp.globe ? 9 : Math.max(16, Math.sqrt((W * H) / (0.8 * MOST))), 1.1 * c.least);
      const refPx = c.px > 1 ? Math.max(28, c.px) : 0;
      for (const k of c.marks) {
        const s = at(k.centre), q = s && k.near ? at(k.near[0]) : null;
        if (!s && !peirceG) continue;
        const px = peirceG ? peirceG.S * set.step * 0.7 : (q ? (set.step * Math.hypot(q[0] - s[0], q[1] - s[1])) / Math.max(1e-9, gapOf(kind, k.centre, k.near[0])) : 1e9);
        const alpha = COPY_ALPHA * ramp(px, crowd, 1.8 * crowd);
        if (!(alpha > 0.02)) continue;
        const rad = refPx > 0 ? markLocalRadius(px, refPx, 0.2, { maxR: COPY_MARK_PX, fadeLo: 0, fadeHi: 0.1 }).r : Math.min(COPY_MARK_PX, 0.2 * px);
        const ms = marksAt(k.centre, k.near, rad, alpha);
        for (const t of ms) { list.push(t); tally.marks++; }
      }
      marks(list, 2.6);
    }

    // The generator's own line, or its centre: his note of Fri 11 Dec 2026, 10:20, "it's too noisy so I should just
    // highlight the mirror or the rotation generator. Don't draw the extra arrows showing ... the delay that's
    // happening". Until then the surface's piece and its copy were drawn as well, filled, a mark in each, and the way
    // the piece's point goes to its copy, with an arrow's head. (tcGenShapes still finds them: `carry` and the checks
    // use where the piece's point goes.)
    // Since his notes of 13-15 Dec 2026 (n-1213-101559, n-1214-130740, n-1214-164724, n-1215-172547), translation,
    // cusp-rotation and glide generators carry directional arrows showing which way the generator moves the surface.
    let long = 0;
    const o = at(grp.p0), e = at(shapes.to);
    const own = (t, dash = null, width = 3) => { if (t) { long += t.long; stroke([{ rows: t.rows, alpha: 1 }], width, 3, dash); } };
    if (fig.way) {
      // (a slide of the plane has no line of its own: the step it takes is shown, from the piece's point to its copy)
      const t = trace(wayCurve(fig.way));
      own(t);
      if (t) arrowheads([{ rows: t.rows, alpha: 1 }], 10, 3.0, { spacing: 160, minLen: 12, edgeMargin: 22 }, [at(fig.way[0]), at(fig.way[1])]);
      dot(fig.way[0], 4.5); dot(fig.way[1], 4.5);
    } else if (fig.horo) {
      // (a turn about a point at infinity: the curve round that point along which it moves the surface, the step it
      // takes on it between two dots. Until Sat 12 Dec 2026 such a generator drew nothing.)
      const t = trace(horoCurve(fig.horo));
      own(t);
      if (t) arrowheads([{ rows: t.rows, alpha: 1 }], 9.5, 2.8, { spacing: 80, minLen: 14, edgeMargin: 16 }, [o, e]);
      const midStep = o && e && Math.hypot(e[0] - o[0], e[1] - o[1]) >= 10
        ? trace(wayCurve([grp.p0, shapes.to])) : null;
      if (midStep && arrows === 0) arrowheads([{ rows: midStep.rows, alpha: 1 }], 9.5, 2.8, { minLen: 8, midOnly: true });
      dot(grp.p0, 4.5); dot(shapes.to, 4.5);
    } else if (fig.wall) {
      const t = wallOf(fig.wall);
      own(t, null, 3.5);
    } else if (fig.line) {
      const t = lineOf(fig.line, fig.lineDir);
      own(t, fig.dashed ? [9, 7] : null);
      if (t && wantArrows && fig.lineDir) {
        if (kind === 'E' || kind === 'H') drawArrowList(anchoredLineArrows(fig.line, fig.lineDir, 85), 1, 9.5, 2.8);
        else arrowheads([{ rows: t.rows, alpha: 1 }], 9.5, 2.8, { spacing: 85, minLen: 16 });
      }
    }
    const ownMarks = fig.centre ? marksAt(fig.centre, fig.near, TURN_MARK_PX, 1) : [];
    if (ownMarks.length) marks(ownMarks, 4.5);
    const mark = ownMarks[0] || null;
    last = { at: o, to: e, type: shapes.what.type, t: now - t0, long, arrows, copies: tally, mark: mark ? { order: n, sense: mark.sense, tails: mark.tails.length, x: mark.x, y: mark.y } : null };
    } finally {
      ctx.restore();
    }
  }

  // (in the frames that are pictures by the page's pacer, as the pattern under it)
  const tick = (now) => { raf = 0; if (!shown) return; if (pictureDue(now)) draw(now); raf = requestAnimationFrame(tick); };
  function show(M, look = {}) {
    if (!M) { hide(); return; }
    if (shown && shown.M.length === M.length && shown.M.every((x, i) => x === M[i]) && shown.fillHome === look.fillHome && shown.fillImage === look.fillImage) return;
    shown = { M: Array.from(M), shapes: null, fig: null, copies: null, grp: null, fillHome: look.fillHome, fillImage: look.fillImage };
    drawnKey = '';
    t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    canvas.hidden = false;
    deps.onChange?.();
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function hide() {
    if (!shown) return;
    shown = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
    last = null;
    deps.onChange?.();
  }

  /**
   * Filter descriptor for omitting the currently highlighted generator (and its group copies) from base G-layer marks.
   */
  function omitFilter() {
    if (!shown) return null;
    const m = deps.getModel(), d = deps.getDomain(), grp = deps.getGroup();
    if (!m || !d || !grp || d.kind !== grp.kind || m.kind !== grp.kind) return null;
    const kind = grp.kind;
    if (!omitCache || omitCache.grp !== grp || omitCache.M !== shown.M) {
      omitCache = { grp, M: shown.M, omit: createGenOmit(kind, grp, shown.M) };
    }
    const omit = omitCache.omit;
    if (!omit) return null;
    const P = deps.picToDom(m, d);
    if (!P) return null;
    let fromMat = null;
    if (kind === 'H') fromMat = d.mid ? mul3(d.midInv, P.M) : P.M;
    else if (kind === 'E') fromMat = invIso('E', m.st.view);
    else fromMat = invIso('S', P.view);
    return { key: omit.key, omit, fromMat };
  }
  return {
    show, hide, isOn: () => !!shown, carry, omitFilter,
    /**
     * For the checks: whether a generator is drawn, of what kind, and where its piece's point and that point's copy
     * stand on the canvas; `long`: how many px of its own line are in the picture; `copies`: how many of its copies are
     * drawn, by kind.
     */
    state: () => ({
      on: !!shown, type: last ? last.type : null, at: last && last.at ? last.at.slice() : null, to: last && last.to ? last.to.slice() : null,
      mark: last && last.mark ? { ...last.mark } : null, long: last ? last.long : 0, arrows: last ? last.arrows : 0, copies: last ? { ...last.copies } : null,
    }),
  };
}
