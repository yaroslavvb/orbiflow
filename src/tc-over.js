// tc-over.js — what a generator does, drawn over the pattern ("Time + Color": the pointer on a generator's row).
//
// His words (Thu 10 Dec 2026): "Hovering over the generator should help me visualize what the generator is doing
// geometrically." What is drawn, since his note of Fri 11 Dec 2026 ("too noisy ... just highlight the mirror or the
// rotation generator"): the generator's own line or centre. Until then also the surface's own piece (the part of it
// nearer to the fluid's point p0 than to any copy of p0), a small mark in it that is not its own mirror image, the
// copy of both that the generator makes, and the way p0 goes to its copy. tcGenShapes still finds all of them.
// And since his note of Sat 12 Dec 2026, 21:50 ("I also want to highlight all the copies of the generators"), every
// copy of it, thinner and paler (tc-copies.js finds them): the same mirror wherever the surface repeats it, the same
// centre of a turn, with the tails that the colors of the picture give it there. (A turn's copies are the pane's own marks
// where it shows the group's: it lays those of this kind in the same yellow, gen-omit.js, and only a copy with tails is laid here.)
//
// The shapes are found in the frame of the fluid's domain, as rows of points of the model (the plane, the sphere, the
// hyperboloid): tcGenShapes, pure. createTcOverlay puts them on a canvas over the picture.

import { mdot as mink } from './hyp.js';
import { I3, apply3, mul3, invIso, flipsIso, moveOf, describeIso, cellOutline, dirichletCell, cellPoint, dot3, cross3, unit3, squareTo, onH, fixOf, toMiddleH } from './tc-group.js';
import { tcLocate } from './tc-kernel.js';
import { step as pointAlong } from './draw-geom.js';
import { createGenOmit } from './gen-omit.js';
import { homeSteps, slideOf } from './gen-names.js';
import { marked, otherSide, turnTails, tailPieces, arrowHeadPath, polylineArrowPlacements, markLocalRadius, markMost, mirrorPen, arrowStep, MARK_FILL, LIT_INK, LIT_RIM } from './marks.js';
import { deepMiddle, layDeepSide } from './hyp-deep-zoom.js';
import { foldPoint } from './fluid-domain-fold.js';
import { tcPlaceOf } from './fluid-domain.js';
import { nowMs, density } from './browser.js';
import { combine3, lerp, smoothstep } from './gl-math.js';
import { walkPlaces } from './clocks.js';
import { walkOf, fewCopies, copiesInView, figureOf, headFigure, figureCopies, flatCopies, tellScrews, turnsOver, cornersOf, leastOf, lineCurve, wallCurve, horoCurve, wayCurve, traceCurve, footH, headingH, headingAt } from './tc-copies.js';
import { markHeadingAt } from './commas.js';
import { appendSphereMark, sphereMarkPieces, sphereMarkAxes, rotatedAxes } from './sphere-marks.js';
import { openShutter, stepsBack } from './lit-exposure.js';
import { createLitCopies, copyAlpha, copyWidth, eighth, lineAt, arrowPeriod, anchorOf, apartOn, partOfHead, copyLook, COPY, MANY_LINES, MANY_MARKS } from './lit-copies.js';
import { listedRound, riemannLineRadius, projectEuclid } from './euclid-chart.js';
import { project } from './chart.js';
import { layDisc } from './paint-2d.js';
import { isSheetChart, sheetOf, sheetLift, sheetCopies, onKnot, PEIRCE_TILE } from './sphere-chart.js';
import { UHP_ID, BAND_ID, PROJ_ID, RIEMANN_ID, GLOBE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';
import { isStripGeom } from './strip-chart.js';
import { evenlyRound, holeRadius, isRingGeom } from './ring-chart.js';
import { roundRim, asBall } from './chart-kinds.js';

const TAU = 2 * Math.PI;
/** What the disc says of its chart's place on the canvas (`name`: hypGeom, sphereGeom or euclidGeom), or null where it says nothing. */
const geomOf = (disc, name) => (typeof disc[name] === 'function' ? disc[name]() : null);
const GEOM = { H: 'hypGeom', S: 'sphereGeom', E: 'euclidGeom' };
/** The chart's geometry where the ball is laid out on a sheet that covers the plane (Peirce's, Lee's, Mercator's: sphere-chart.js, sheetOf), or null. */
const peirceGeomOf = (kind, disc) => (kind === 'S' && isSheetChart(disc.sphereChart) ? geomOf(disc, 'sphereGeom') : null);

/**
 * Active chart clip region for the Time + Color generator overlay canvas, in CSS px.
 * Ensures highlighted generator lines, copies, arrows, and partial turn marks stay inside
 * every bounded chart (`disc`, `klein`, `equi`, `log`, `area`, `soft`, `uhp`, `band`, a tube's `ring`,
 * `globe`, `projdisc`, `lambert`, `proj`, `riemann`).
 */
export function overlayClipOf(kind, disc) {
  if (!disc) return { type: 'none' };
  if (kind === 'H') {
    const G = geomOf(disc, 'hypGeom');
    if (!G) return { type: 'none' };
    if (G.deep) return G.deep.mode === 2 ? { type: 'none' } : { type: 'deep', deep: G.deep, W: G.W, H: G.H };
    if (G.chartId === UHP_ID) return { type: 'rect', x: 0, y: 0, w: G.W, h: G.y0 };
    if (G.chartId === BAND_ID) {
      return G.upright
        ? { type: 'rect', x: G.xLeft, y: 0, w: G.xRight - G.xLeft, h: G.H }
        : { type: 'rect', x: 0, y: G.yTop, w: G.W, h: G.y0 - G.yTop };
    }
    if (isStripGeom(G)) return { type: 'none' };
    return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx, ...(isRingGeom(G) ? { hole: holeRadius(G) } : null) };
  }
  if (kind === 'S') {
    const G = geomOf(disc, 'sphereGeom');
    if (G && (G.chartId === GLOBE_ID || G.chartId === PROJDISC_ID || G.chartId === LAMBERT_ID)) {
      return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx };
    }
    return { type: 'none' };
  }
  if (kind === 'E') {
    const G = geomOf(disc, 'euclidGeom');
    if (G && (G.chartId === PROJ_ID || G.chartId === RIEMANN_ID)) return { type: 'circle', cx: G.cx, cy: G.cy, r: G.Rpx, G };
    return { type: 'none' };
  }
  return { type: 'none' };
}

function applyOverlayClip(ctx, clip) {
  if (!clip || clip.type === 'none') return false;
  ctx.beginPath();
  if (clip.type === 'circle') {
    if (clip.G) layDisc(ctx, clip.G); else ctx.arc(clip.cx, clip.cy, clip.r, 0, TAU);
    if (clip.hole) { ctx.moveTo(clip.cx + clip.hole, clip.cy); ctx.arc(clip.cx, clip.cy, clip.hole, 0, TAU, true); }
  } else if (clip.type === 'rect') {
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
  } else if (clip.type === 'deep') {
    layDeepSide(ctx, clip.deep, clip.W, clip.H);
  }
  ctx.clip();
  return true;
}

/**
 * Sample a spherical great circle or mirror wall arc into S^2 points, lift continuously onto the sheet in front
 * (`sheetLift`: Peirce's square, Lee's triangle, Mercator's strip), and stamp across all the copies of the ball in
 * sight (`tiles`: sheetCopies). A vertex of a row has its point of the ball with it, and which way up its copy lies
 * (lit-exposure.js, openShutter).
 */
export function stampPeirceOverlayCurve(ptsS2, closed, peirceG, tiles, W, H, pad = 40) {
  if (!ptsS2 || ptsS2.length < 2 || !peirceG || !tiles || !tiles.length) return null;
  const lifted = sheetLift(peirceG.chartId, ptsS2, closed, false);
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
    // (a copy of the ball as sheetCopies gives it, { s, u, v, even }, or Peirce's own { m, n, even })
    const mu = tile.u !== undefined ? tile.u : tile.m * PEIRCE_TILE, nv = tile.v !== undefined ? tile.v : tile.n * PEIRCE_TILE, sgn = tile.s !== undefined ? tile.s : tile.even ? 1 : -1;
    const x0 = cx + S * (mu + (sgn > 0 ? uMin : -uMax) + ox);
    const x1 = cx + S * (mu + (sgn > 0 ? uMax : -uMin) + ox);
    const y0 = cy - S * (nv + (sgn > 0 ? vMax : -vMin) + oy);
    const y1 = cy - S * (nv + (sgn > 0 ? vMin : -vMax) + oy);
    if (x1 < -pad || x0 > W + pad || y1 < -pad || y0 > H + pad) continue;
    const row = new Array(closed ? nPts + 1 : nPts);
    for (let i = 0; i < nPts; i++) {
      row[i] = [cx + S * (mu + sgn * lpts[i][0] + ox), cy - S * (nv + sgn * lpts[i][1] + oy), lifted.s2[i], sgn];
    }
    if (closed && lifted.kind === 'closed') {
      row[nPts] = row[0].slice();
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
  const u = squareTo(n), v = cross3(n, u), pts = new Array(steps);
  for (let k = 0; k < steps; k++) pts[k] = pointAlong('S', u, v, (TAU * k) / steps);
  return pts;
}

function sampleSphereWallPts(w) {
  const c = wallCurve('S', w);
  if (!c) return null;
  const N = w.type === 'semi' ? 48 : Math.max(12, Math.ceil(c.len * 24)), pts = new Array(N + 1);
  for (let k = 0; k <= N; k++) pts[k] = c.f((c.len * k) / N);
  return pts;
}

/**
 * How large a generator that is lit is drawn over the picture, in parts of the largest of the pane's own marks there (marks.js, markMost): a turn's mark (the radius markShape takes), nearly twice as large as those, to be found on a busy picture; how wide its line is, and a mirror's, more than twice as wide as the pane's;
 * its arrowheads, and those of a step or a slide; and the dots at the two ends of a step. Its copies are smaller (lit-copies.js, copyLook).
 */
export const OWN = Object.freeze({ mark: 1.9, line: 0.6, wall: 0.7, head: 1.9, stepHead: 2, dot: 0.9 });
/**
 * The pane's mark of that point, or its mirror, lies under the generator in the same yellow (gen-omit.js), and is larger where a wallpaper has been brought nearer (disc.js, markPen, litSize): the generator is so many times as large as that at the least. Until Tue 29 Dec 2026 it kept its size, and at three times the zoom the 4 of 442 was a
 * diamond with a smaller one in it, and a mirror a broad pale band with a thin line in it.
 */
const PAST = 1.25;

/** Of a row of points on the canvas, W by H, the place nearest its middle, and the first and the last of the points that lie on it. */
function placesIn(row, W, H) {
  let best = row[0], far = Infinity;
  for (let i = 1; i < row.length; i++) {
    const [ax, ay] = row[i - 1], ux = row[i][0] - ax, uy = row[i][1] - ay, l = ux * ux + uy * uy, t = l > 0 ? Math.max(0, Math.min(1, ((W / 2 - ax) * ux + (H / 2 - ay) * uy) / l)) : 0, x = ax + t * ux, y = ay + t * uy, d = Math.hypot(x - W / 2, y - H / 2);
    if (d < far) { far = d; best = [x, y]; }
  }
  const on = row.filter(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H);
  return on.length ? [best, on[0], on[on.length - 1]] : [best];
}

/** The point a part `t` of the shortest way from a to b. */
function between(kind, a, b, t) {
  if (kind === 'E') return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
  if (kind === 'S') {
    const c = Math.max(-1, Math.min(1, dot3(a, b))), w = Math.acos(c), s = Math.sin(w);
    if (s < 1e-9) return a.slice();
    const ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
    return unit3(combine3(ka, a, kb, b));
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
  // H: the centre is carried to the origin, turned there, and carried back
  const T = toMiddleH(c), M = mul3(mul3(invIso('H', T), [cs, -sn, 0, sn, cs, 0, 0, 0, 1]), T);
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
    const n = axis, u = squareTo(n), v = cross3(n, u);
    for (let k = 0; k <= steps; k++) out.push(pointAlong('S', u, v, (TAU * k) / steps));
    return out;
  }
  const { c0, d } = footH(axis, near);
  for (let k = 0; k <= steps; k++) out.push(onH(pointAlong('H', c0, d, reach * (2 * k / steps - 1))));
  return out;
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
    return { type: 'ray', a, d: headingH(a, cellPoint(kind, p0, cell, P[infIdx])) };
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
  const st = motionSteps(kind, M, p0), fix = fixOf(kind);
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

/** How far the point p stands from a row of points, px, the row's two ends drawn on. */
function offRow(p, row) {
  let best = Infinity;
  for (let i = 1, last = row.length - 1; i <= last; i++) {
    const [ax, ay] = row[i - 1], ux = row[i][0] - ax, uy = row[i][1] - ay, l2 = ux * ux + uy * uy;
    const t = l2 > 0 ? ((p[0] - ax) * ux + (p[1] - ay) * uy) / l2 : 0, s = Math.max(i > 1 ? 0 : -Infinity, Math.min(i < last ? 1 : Infinity, t));
    best = Math.min(best, Math.hypot(p[0] - ax - s * ux, p[1] - ay - s * uy));
  }
  return best;
}
/**
 * How far a thing of the drawing went between two pictures, px. A thing stands at `at`, the middles of its mark (a sheet of
 * the ball shows it more than once: the nearest two are taken), and along `rows`, its line, which goes as far as it goes
 * across itself: one that slides along itself does not move.
 */
export function wentPx(was, is) {
  const least = (list, f) => list.reduce((m, x) => Math.min(m, f(x)), Infinity);
  let far = 0;
  if (is.at.length && was.at.length) far = least(is.at, (p) => least(was.at, (o) => Math.hypot(p[0] - o[0], p[1] - o[1])));
  const r = was.rows.length && is.rows[0];
  if (r) for (const i of [0, r.length >> 1, r.length - 1]) far = Math.max(far, least(was.rows, (o) => offRow(r[i], o)));
  return far;
}

/** Whether the model, its domain and its group are there, and of one kind (the page may be between two surfaces). */
const fits = (m, d, grp) => !!(m && d && grp && d.kind === grp.kind && m.kind === grp.kind);

/** The matrix that carries a point of the picture to the frame the generators are told in. */
function fromPicture(kind, m, d, P) {
  // (the generators are told in the frame of the surface's own piece, the picture in that of the fluid's, which may
  // have a middle of its own: fluid-domain-kernel.js, openDomainH)
  if (kind === 'H') return d.mid ? mul3(d.midInv, P.M) : P.M;
  return invIso(kind, kind === 'E' ? m.st.view : P.view);
}

/** Of the arrowheads that crowd towards a rim a line by itself has those in a moving picture that stand so far apart, px. */
const CLOSE_PX = 2;
/** Has the list (copiesFor) many lines? */
const manyIn = (c) => !!c && c.lines.length + c.walls.length + c.horos.length + c.ways.length > MANY_LINES;
/** What goes along a line has arrowheads on it. */
const goesAlong = (fig) => fig.type === 'slide' || fig.type === 'limit' || fig.type === 'glide';
/** The point that a slide of the plane is shown from, for it has no line of its own: the piece's. On most strips that lies a little beyond the edge of the band, and there the slide is shown from within it. */
const onBand = ({ st }, p0) => { const most = 0.7 * (st.L / 2); return st.frieze && Math.abs(p0[1]) > most ? [p0[0], Math.sign(p0[1]) * most, 1] : p0; };

/**
 * A dashed line's row, begun so that a dash begins where it passes the middle of the window: a moving picture has more of the line beyond the window than one
 * that stands, and the dashes are to stay where they are. One that begins in the window is begun there. `lap`: a dash and a gap, px.
 */
function dashRow(row, W, H, lap) {
  if (row[0][0] > 0 && row[0][0] < W && row[0][1] > 0 && row[0][1] < H) return row;
  let best = Infinity, foot = 0, run = 0;
  const long = row.map((q, i) => { const p = row[i - 1], l = p ? Math.hypot(q[0] - p[0], q[1] - p[1]) : 0, t = l > 0 ? Math.max(0, Math.min(1, ((W / 2 - p[0]) * (q[0] - p[0]) + (H / 2 - p[1]) * (q[1] - p[1])) / (l * l))) : 0, d = p ? Math.hypot(W / 2 - p[0] - t * (q[0] - p[0]), H / 2 - p[1] - t * (q[1] - p[1])) : Infinity; if (d < best) { best = d; foot = run + t * l; } run += l; return run; });
  const cut = foot % lap, i = long.findIndex((x) => x > cut), t = i > 0 ? (cut - long[i - 1]) / (long[i] - long[i - 1]) : 0;
  return i > 0 && cut > 0 ? [[0, 1].map((k) => row[i - 1][k] + t * (row[i][k] - row[i - 1][k])), ...row.slice(i)] : row;
}
/** Arrowheads of one strength, a dark edge under them. */
function drawHeads(ctx, ink, list, alpha, size, edge) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ink.halo; ctx.lineWidth = edge; ctx.fillStyle = ink.image;
  if (typeof Path2D === 'function') {
    const p = new Path2D();
    for (const pl of list) arrowHeadPath(p, pl.x, pl.y, pl.ux, pl.uy, size * (pl.part || 1));
    ctx.stroke(p); ctx.fill(p);
  } else {
    ctx.beginPath();
    for (const pl of list) arrowHeadPath(ctx, pl.x, pl.y, pl.ux, pl.uy, size * (pl.part || 1));
    ctx.stroke(); ctx.fill();
  }
}

/**
 * The rows of a line on Riemann's sphere, cut where the next parallel copy, `gap` away on the plane, comes nearer on the
 * canvas: the parts go to `bins` by how near (four steps), those with room for an arrowhead to `heads` as well (null: none
 * are wanted), and closer than a pixel and a half the line ends.
 */
function cutByGap(rows, globe, gap, bins, heads) {
  const { cx, cy, Rpx, stereoR, riemannView: Rv } = globe;
  const invR = 1 / Math.max(1, Rpx), base = (Rpx / Math.max(1e-6, stereoR)) * gap;
  const stepAt = (sx, sy) => {
    const ux = (sx - cx) * invR, uy = -(sy - cy) * invR, r2 = ux * ux + uy * uy;
    if (r2 > 1.02) return 0;
    const sz = Math.sqrt(Math.max(0, 1 - r2));
    const qz = Rv[2] * ux + Rv[5] * uy + Rv[8] * sz;
    return base * Math.max(0, 1 + qz);
  };
  for (const row of rows) {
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
      if (heads && sp >= 14) {
        if (!aCur) { aCur = [a, b]; heads.push(aCur); }
        else aCur.push(b);
      } else aCur = null;
    }
  }
}

/**
 * The overlay. deps: { canvas, getModel(), getDomain() (the fluid's), getGroup() (tcGroup of the surface: kind, p0,
 * faces), getDisc() (toScreen), getTheta() (how far each feature's figure is turned), isDark(), picToDom(model, domain),
 * ink() → { home, image, halo } colours, defer(fn): fn in the slack after a picture (loop.js, later), and again after the
 * next while it answers true, soon(fn): the same for what has to come although the pictures leave none, again(): one more
 * picture of what is lit }.
 * show(M) draws the generator M (a matrix in the frame of the fluid's domain) until hide(). It has no loop of its own: the
 * page's calls frame() when it has drawn the pattern (page-loop.js, 'pattern.lit'), so that the two are of one picture.
 * show(M, { row: true }): a row of the card tells of M. Then getDomain and getGroup are asked for the piece that the card
 * lists, getPlan for the assignment's plan on it (tc-kernel.js; null: none is on, or the domain has it), and still() whether
 * the print shows its colours alone. planNow(): the plan that the picture itself is drawn by, whoever lights the generator (null:
 * it shows no assignment, or not yet).
 */
export function createTcOverlay(deps) {
  const canvas = deps.canvas;
  if (!canvas || typeof canvas.getContext !== 'function') return { show() {}, hide() {}, frame() {}, isOn: () => false, carry: () => null, omitFilter: () => null, drew: () => null, state: () => ({ on: false }) };
  const ctx = canvas.getContext('2d');
  let shown = null, last = null, t0 = 0, drawnKey = '', omitCache = null;
  const litCopies = createLitCopies();
  let stood = new Map();                 // (where each thing of the last picture stood: wentPx)
  let way = null, seat = { G: null, t: -Infinity, stepPx: 0 };   // (the motion of the page's last picture; and how its chart stood, when, and how far it had gone)
  let walk = { grp: null, key: '', most: 0, list: [] };   // (the copies of the piece in the view: the same ones for every generator)
  const MOST = 900;                      // (how many copies of the piece are walked to, at the most)
  let held = null, stayed = null;        // (the copy that the last picture had lit, where that was in the picture: { grp, at: PLACES, each with the point of the generator's own frame that it showed, deep: past 16 times, stayed }; and
                                         //  the symmetry that this one has it by still, sameCopy)
  let told = null, kept = null;          // (where the piece's own point stood in the last picture, { grp, p, home }, a point of the picture, and the symmetry that had brought it there, homeMotion; and the symmetry by which this one tells of the surface as that did, keptFrame)
  const PLACES = [0.2, 0.5, 0.8].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [x, y]));
  /**
   * The symmetry that leaves what is lit at the copy where the last picture had it, however the camera tells of the surface now (from: fromPicture): the places of the window hardly move from one picture to the
   * next, so each shows the same place of the same copy, then and now. It is told by the one that lies farthest inside of the piece. null: the pictures are too far apart to say.
   */
  function sameCopy({ grp, at }, from, disc) {
    const set = walkOf(grp); let best = null, most = 0;
    for (const [x, y, then] of at) {
      const pt = then && disc.toPoint(x, y); if (!pt || !pt.p || !pt.p.every(Number.isFinite)) continue;
      const now = onH(apply3(from, pt.p)), a = tcLocate(set, then).g, b = tcLocate(set, now).g, q = onH(apply3(invIso('H', a), then));
      // (how far it lies from the nearest side of the piece, over how far it has gone: by a side it may have crossed it, and by a corner several)
      const room = Math.min(...set.walls.map(({ w }) => Math.asinh((q[2] * (w[2] - 1) - q[0] * w[0] - q[1] * w[1]) / Math.sqrt(2 * (w[2] - 1))))) - 2 * gapOf('H', q, onH(apply3(invIso('H', b), now)));
      if (room > most) { most = room; best = mul3(b, invIso('H', a)); }
    }
    return best;
  }

  /**
   * The symmetry that leaves the surface told as the last picture told it, whichever copy of the piece lies in the middle by now (from: fromPicture; `motion`: how the picture came since, null: it stands). As a picture slides, the middle goes over one wall of the piece after another, and
   * with it the frame that the generators and the list of their copies are told in. The list has the copies that the window showed: by the new frame it was laid turned over, or turned round, and on the band, in the half-plane and far in on a disc a tenth to a third of the lines at the window's sides were gone
   * for that picture, one in three on ∗237 (found by a reader, Mon 28 Dec 2026). null: that cannot be said.
   */
  function keptFrame(grp, from, motion) {
    if (!told || told.grp !== grp) return null;
    const M = motion ? stepsBack('H', motion, null, -1) : null, x = onH(apply3(from, M ? apply3(M, told.p) : told.p)), set = walkOf(grp), { g } = tcLocate(set, x);
    return gapOf('H', x, onH(apply3(g, grp.p0))) < 0.1 * set.step ? g : null;
  }
  /** Is the symmetry M the one that does nothing? */
  const isOne = (M) => M.every((v, i) => Math.abs(v - (i % 4 ? 0 : 1)) < 1e-6);

  /** The place of the picture in the middle of the window, where that is not its own: past 16 times the deep camera's lies far outside of the window. */
  const middleOf = (kind) => {
    const G = kind === 'H' ? geomOf(deps.getDisc(), 'hypGeom') : null, T = G && G.deep ? deepMiddle(G.deep, G.W, G.H).T : null;
    return T ? [T[2], T[5], T[8]] : [0, 0, 1];
  };

  /** The symmetry (one that costs nothing) that brings the surface's own piece nearest the middle of the view; and as the picture goes, the one that leaves it told as it was until its copies are looked for anew (keptFrame). */
  function homeMotion(kind, d, grp, P, m, from, motion) {
    stayed = null; kept = null;
    if (kind === 'E') {
      const steps = homeSteps(m, d, grp.p0);
      return steps && slideOf(d, steps);
    }
    if (kind === 'S') {
      const V = P.view, c = [V[6], V[7], V[8]];           // (the point of the sphere in the middle of the globe)
      let best = null, bd = -2;
      for (const k of d.group || []) { const q = apply3(k, grp.p0), v = dot3(q, c); if (v > bd) { bd = v; best = k; } }
      return best ? Array.from(best) : null;
    }
    // (past 16 times the surface stands by the deep camera's own middle, and nothing that is lit was in the picture. So it is the copy in the middle of the window that is lit there. But one that is in the picture
    //  stays lit, as the zoom passes 16 in and out too: it leapt to another mirror there. Out again it stays until the tile in the middle of the chart, whose copy is lit below 16 times, is another one)
    const disc = deps.getDisc(), G = geomOf(disc, 'hypGeom'), deep = !!(G && G.deep), was = held && held.grp === grp && (deep || held.deep || held.stayed) ? held : null, as = was && sameCopy(was, from, disc);
    if (as && (deep || was.deep || !(G.cx >= 0 && G.cx <= G.W && G.cy >= 0 && G.cy <= G.H) || as.every((v, i) => Math.abs(v - was.stayed[i]) < 1e-6 * (1 + Math.abs(v))))) return (stayed = as);
    const over = deep && d.walls ? invIso('H', foldPoint(d, apply3(P.M, middleOf('H'))).M) : null, home = over && d.mid ? mul3(d.midInv, mul3(over, d.mid)) : over;
    kept = keptFrame(grp, from, motion);
    // (past 16 times it goes by whether what is lit is still in the picture, above)
    return !deep && kept && shown.copies && !shown.again && deps.defer && !isOne(kept) ? kept : home;
  }

  /**
   * The same for a generator that a row tells of, on the surface's own piece under an assignment `tc`: of the symmetries after which it is
   * worth what it is at home `home`, where that is one, else the one that brings the piece nearest the place q. Every copy of a generator is
   * a generator too, but where the values do not commute (a reversal with offsets, permutations) one of another offset or permutation.
   * (Until Fri 25 Dec 2026 the nearest copy was lit whatever it was worth: on ∗223 under t6.r5.r1.3 the row said "backwards, ⅚ of a
   * period later", and the mirror that it lit ran ⅙ later.)
   */
  function homeAlike(kind, tc, q, home) {
    const { N, mul, vals, p0 } = tc, fix = fixOf(kind), valueOf = (g) => tcLocate(tc, fix(apply3(g, p0))).vi, x = valueOf(shown.M);
    // (in a print that stands still only the colours are to be seen)
    const same = deps.still?.() ? (a, b) => vals[a].p.every((c, i) => c === vals[b].p[i]) : (a, b) => a === b;
    const alike = (v) => same(mul[v * N + x], mul[x * N + v]);
    if (home && alike(valueOf(home))) return home;
    const at = tcLocate(tc, q);
    let best = null, least = Infinity;
    const look = (g, vi) => {
      if (!alike(mul[at.vi * N + vi])) return;
      const h = mul3(at.g, g), far = gapOf(kind, fix(apply3(h, p0)), q);
      if (far < least) { least = far; best = h; }
    };
    // (from the copy that q lies in: that one, a near one of each value, of which one leads to a value that commutes with all, and those next door)
    tc.reps.forEach(look);
    for (const wl of tc.walls) look(wl.g, wl.vi);
    return best;
  }

  /**
   * The maps the drawing uses between the frame of the fluid's domain and the canvas, in css pixels: `at` (a point of
   * the model to the canvas, with the picture's own point there as its third; null where the chart does not show it), `back`
   * (the other way; null off the chart), and `far` (how far a point of the canvas is from the middle of the picture, in the
   * model's measure: on the hyperbolic plane, and on a globe, where it is the angle from the point that faces the eye; 0 on the
   * plane).
   */
  function mapsOf(m, d, grp, disc, motion = null) {
    // (an assignment on the surface's own piece: the copies are counted from the one that the picture is told from, tcViewInto, and it is
    //  not brought home by the walls, for that would lose the count)
    const kind = grp.kind, tc = shown.row && !d.tc ? deps.getPlan() : null, P = deps.picToDom(m, tc ? { ...d, tc, walls: [] } : d);
    if (!P) return null;
    const from = fromPicture(kind, m, d, P), home = homeMotion(kind, d, grp, P, m, from, motion);
    const h = tc ? homeAlike(kind, tc, fixOf(kind)(apply3(from, middleOf(kind))), home) : home, hi = h ? invIso(kind, h) : null;
    // (the plane and the ball are never told anew, and there it is the piece alone that is another one)
    const was = kind === 'H' ? kept : told?.grp === grp ? told.home || I3 : null, since = was ? (hi ? mul3(hi, was) : was) : undefined;
    const to = kind === 'H' ? invIso('H', from) : kind === 'E' ? m.st.view : P.view;
    const toPic = kind === 'H' ? (x) => onH(apply3(to, x)) : (x) => apply3(to, x), fromPic = kind === 'H' ? (q) => onH(apply3(from, q)) : (q) => apply3(from, q);
    const pic = (s) => { const pt = disc.toPoint(s[0], s[1]); return pt && pt.p && Number.isFinite(pt.p[0]) && Number.isFinite(pt.p[1]) && Number.isFinite(pt.p[2]) ? pt.p : null; };
    // (of Riemann's sphere over a flat surface the pane's map gives the far side too: nothing is drawn through the ball)
    const ball = kind === 'E' && asBall(disc.euclidChart) && typeof disc.unitAt === 'function';
    // (far in on that ball the plane's own middle is thousands of cells away: what is told of the lines goes out from the picture's own place)
    const globe = ball ? geomOf(disc, 'euclidGeom') : null, round = listedRound(globe), mid = fromPic(round ? [round[0], round[1], 1] : [0, 0, 1]);
    const reach = typeof disc.radius === 'function' ? disc.radius() : kind === 'E' ? 40 : 7;
    const lineReach = globe && globe.subtype === 'wallpaper' ? riemannLineRadius(globe) * Math.sqrt(Math.max(1, Math.min(150, globe.zoom / 8))) : reach;
    // (the chart as it stands, asked once: the pane reckons it anew for each point that it is asked for, and there are thousands. A ball's sheets show a point more than once, and which of its places is meant is the pane's to say)
    const chart = kind === 'S' ? null : geomOf(disc, GEOM[kind]), put = !chart ? (p) => disc.toScreen(p) : kind === 'H' ? (p) => project(chart, p) : (p) => projectEuclid(chart, p), ring = chart && kind === 'H' && isRingGeom(chart) ? chart : null;
    const toPicModel = (x) => toPic(kind === 'H' ? onH(h ? apply3(h, x) : x) : h ? apply3(h, x) : x);
    return {
      /** The matrix that takes a point of the generators' frame to the picture's; and the symmetry that is in it. */
      to: h ? mul3(to, h) : to,
      home: h,
      at: (x) => { const q = toPicModel(x), s = put(q); if (!s || !Number.isFinite(s[0] + s[1]) || (globe && !(s[2] > 1e-9))) return null; s[2] = q; return s; },
      toPic: toPicModel,
      /** The surface is told as in the last picture, though another copy of its piece lies in the middle now. And where it is told otherwise: the matrix that takes a point of that picture's frame to this one's (undefined: that cannot be said). */
      stays: !!h && h === kept,
      since: since && isOne(since) ? null : since,
      /** A direction at a point of the picture, as the generators' frame has it. */
      fromPic: (v) => { const x = apply3(from, v); return hi ? apply3(hi, x) : x; },
      /** The point of the model in the middle of the chart (E, H), and how far from it the picture shows anything. */
      mid: hi ? apply3(hi, mid) : mid,
      reach,
      lineReach,
      // (and how far a line of the hyperbolic plane is looked for. A tube's ring goes round by its one line, and that is laid once: over itself it was twice as strong by the seam)
      lineFar: ring ? ring.half : reach + 1.5,
      round: ring && { T: h ? mul3(to, h) : to, len: ring.len, repeats: ring.repeats },
      globe,
      // (the projective disc and Riemann's sphere show the plane to its end; the chart of a rosette's radii has none of its centre)
      long: kind === 'E' && (asBall(disc.euclidChart) || disc.euclidChart === 'proj'),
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
    const m = deps.getModel(), d = deps.getDomain(shown?.row), grp = deps.getGroup(shown?.row), disc = deps.getDisc();
    if (!shown || !Array.isArray(pts) || !disc || !fits(m, d, grp)) return null;
    const mp = mapsOf(m, d, grp, disc);
    if (!mp) return null;
    const fix = fixOf(grp.kind);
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
    // (Riemann's sphere, near the plane's infinity: those points stand behind it, and what tells its views apart is how the ball itself
    // stands, to a twentieth of a px at its edge, and where)
    const { limb } = mp, rv = limb && Array.isArray(disc.riemannView) ? [...disc.riemannView.map((v) => Math.round(20 * limb.R * v)), limb.cx.toFixed(2), limb.cy.toFixed(2)].join(',') : '';
    const pG = peirceGeomOf(grp.kind, disc);
    const pv = pG ? `${pG.ox.toFixed(4)},${pG.oy.toFixed(4)},${pG.S.toFixed(2)}` : '';
    const hG = grp.kind === 'H' ? geomOf(disc, 'hypGeom') : null;
    const hv = hG && hG.rk >= 0 ? `${hG.rk}:${hG.ra.toFixed(4)}` : '';
    return [W, H, dpr, disc.chart, disc.sphereChart, disc.euclidChart, disc.zoom, rv, pv, hv, ...pts].join('|');
  }

  /**
   * The generator's copies in the picture. They are looked for anew when the picture has moved by a good part of a
   * step or grown by a tenth, not at every frame of a drag: each stands at its place of the surface meanwhile. When it has
   * turned by ten degrees, too, which moves nothing in the middle and brings others in at the corners of the window, and
   * anywhere in a chart that is not round; and by one degree when the motion is over (`still`). That look is taken between two
   * pictures: a turn goes on and on, and the many copies of ∗642 take some milliseconds. Until 24 Dec 2026 a turn brought
   * none: after a quarter of one, 82 of the 96 copies on 632 were drawn.
   */
  function copiesFor({ grp, mp, disc, W, H, key }, still = false) {
    const fig = shown.fig, set = walkOf(grp), kind = grp.kind, few = fewCopies(grp);
    /** Where a step of the surface from x goes on the canvas, x being at s: how far, px, and which way. */
    const stepOn = (x, s) => {
      const d = kind === 'E' ? [x[0] + 0.1 * set.step, x[1], 1] : kind === 'H' ? between('H', x, gone(x), Math.min(1, 0.1 * set.step)) : between('S', x, goneS(x), Math.min(1, 0.1 * set.step));
      const e = s && mp.at(d);
      return e ? { px: 10 * Math.hypot(e[0] - s[0], e[1] - s[1]), dir: Math.atan2(e[1] - s[1], e[0] - s[0]) } : { px: 0, dir: 0 };
    };
    const was = shown.copies, again = shown.again;
    const sameReach = !mp.globe || (was && Math.abs((was.lineReach || 0) - mp.lineReach) <= 0.1 * mp.lineReach);
    shown.again = false;
    if (!again && was && was.grp === grp && was.W === W && was.H === H && was.chart === disc.euclidChart + '|' + disc.chart && sameReach) {
      if (few) return was;
      const s = mp.at(was.mid), { px, dir } = stepOn(was.mid, s), gone = s ? Math.hypot(s[0] - was.at[0], s[1] - was.at[1]) / was.px : Infinity, grown = Math.abs(Math.log(px / was.px));
      const stands = gone < 0.3 && grown < 0.1, turned = mp.stays || (!was.whole && Math.cos(dir - was.dir) < Math.cos((still ? 1 : 10) * Math.PI / 180));
      // (one look between two pictures, asked for by soon(): on a screen of 120 Hz a print that takes all of its time leaves no turn over, loop.js. A picture that has not gone a whole step yet waits for it as well: until Mon 28 Dec 2026 the
      //  one that had gone a third of one looked for them itself, at Play ×8 one in three)
      if (stands && !turned) return was;
      if (deps.defer && (stands || (!still && gone < 1 && grown < 0.4))) {
        if (!shown.looking) { shown.looking = true; (deps.soon || deps.defer)(lookAgain); }
        return was;
      }
    }
    // (the middle of the picture, and not of a ball or a disc that was zoomed in about a pointer: that has its own outside the window, a
    // ball's half a million px)
    const pv = typeof disc.paintView === 'function' ? disc.paintView() : null, seen = mp.limb && typeof disc.middle === 'function' ? disc.middle() : null;
    const at0 = seen || (pv ? [pv.cx, pv.cy] : [W / 2, H / 2]), [midX, midY] = at0[0] >= 0 && at0[0] <= W && at0[1] >= 0 && at0[1] <= H ? at0 : [W / 2, H / 2];
    const mid = kind === 'S' ? grp.p0 : ((mp.plane || mp.limb) && mp.back([midX, midY])) || mp.mid, at = mp.at(mid) || [midX, midY];
    // (the lines of the plane are told outright, farther out than the picture shows; everything else by the walk)
    const flatReach = mp.globe ? mp.lineReach + set.step : mp.reach * 1.3 + set.step;
    // (far in on the ball most of them pass beside the window: there those alone that come near what it shows)
    const lines = fig.line && !fig.wall && kind === 'E', about = lines && mp.globe && mp.globe.zoom > 8 ? planeShown(mp, W, H) : { o: mp.mid, reach: flatReach - set.step };
    const flat = lines && about ? flatCopies(grp, fig.line, about.o, about.reach + set.step, fig.lineDir) : [];
    const walked = fig.centre || fig.way || fig.horo || fig.wall || (fig.line && kind !== 'E');
    const most = fig.wall && kind === 'E' && !mp.globe && disc.euclidChart !== 'ring' ? 2400 : MOST;
    if (walked && !(walk.grp === grp && walk.key === key && walk.most === most)) {
      const from = mp.limb ? walkPlaces(W, H, mp.limb).map(mp.back).filter(Boolean) : mid;
      walk = { grp, key, most, list: copiesInView(grp, mp.at, W, H, from, most, mp.round) };
    }
    const list = walked ? walk.list : [], found = figureCopies(grp, fig, list, was && was.grp === grp ? was : null, mp.since, mp.round);
    const own = fig.line && !fig.wall && kind === 'E' ? fig.line : null;
    for (const l of flat) {
      if (!own || Math.hypot(l.n[0] - own.n[0], l.n[1] - own.n[1]) > 1e-6 || Math.abs(l.c - own.c) > 1e-6 * set.scale) {
        found.lines.push(l);
        found.lineDirs.push(l.dir || null);
      }
    }
    // (`whole`: all of a round picture is in the window, and a turn brings nothing into it)
    const G = kind === 'H' ? geomOf(disc, 'hypGeom') : null, whole = !!G && roundRim(kind, G.chart) && G.cx >= G.Rpx && G.cy >= G.Rpx && G.cx + G.Rpx <= W && G.cy + G.Rpx <= H;
    return (shown.copies = { grp, W, H, chart: disc.euclidChart + '|' + disc.chart, mid, at, lineReach: mp.lineReach, whole, ...stepOn(mid, at), least: list.cut ? list.least : 0, ...found });
  }
  /** What the window of Riemann's sphere shows of the plane, as far out as lines are drawn: about which point of it, and how far from that; null: all of it lies farther out. */
  function planeShown(mp, W, H) {
    const at = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) { const x = mp.back([(W * i) / 8, (H * j) / 6]); if (x && Math.hypot(x[0] - mp.mid[0], x[1] - mp.mid[1]) <= mp.lineReach) at.push(x); }
    const o = at.length && [0, 1].map((k) => at.reduce((sum, x) => sum + x[k], 0) / at.length);
    return o && { o, reach: 1.25 * Math.max(...at.map((x) => Math.hypot(x[0] - o[0], x[1] - o[1]))) };
  }
  /**
   * The colors and the times that lie under a turn that is lit (tc-copies.js, tellScrews): { tc, at, still, key }. They are read off the picture, whoever lights the turn and whichever piece it is told on. `key`: what tells one assignment, and one place of the generators' frame in it, from the next.
   */
  function underNow({ grp, mp }) {
    const tc = deps.planNow?.(), m = deps.getModel();
    if (!tc) return { key: '' };
    const at = (x) => tcLocate(tc, tcPlaceOf(m, tc, mp.toPic(x))).vi, still = !!deps.still?.();
    return { tc, at, still, key: [tc.uid, tc.text, at(grp.p0), still].join(' ') };
  }
  /** The copies of what is lit (copiesFor), and where that is a turn itself and each of them as the screw that the picture makes of it. They are told anew where there are others, where the assignment is another one, and where the generators' frame stands elsewhere in it. */
  function copiesOf(v, still = false) {
    const c = copiesFor(v, still), { grp, mp, under } = v;
    if (!under || (c.screws === under.key && !mp.since)) return c;
    if (under.tc) shown.lies = tellScrews(grp, shown.fig, c.marks, under, mp.since === undefined ? null : shown.lies, mp.since); else for (const k of [shown.fig, ...c.marks]) k.m = 0;
    c.screws = under.key; c.marks = c.marks.slice();         // (a list of its own: lit-copies.js keeps what it has found of one)
    return c;
  }

  /** What the hundreds of copies `c` that a picture in motion has in the view v are laid by (lit-copies.js, layLines). */
  function manyOf({ grp: { kind }, grp, mp, disc, W, H, penAt }, c, ink = null) {
    const { fig } = shown, arrows = goesAlong(fig), far = kind === 'H' ? mp.lineFar : mp.reach;
    // (as far as its arrowheads are looked for. On the soft disc, whose rim is the plane's infinity, those go farther out than the lines do at rest)
    const long = arrows && kind === 'H' ? 2 * far : far, curveOf = { wall: (w) => wallCurve(kind, w, mp.mid, far, mp.long), line: (l, dir) => lineCurve(kind, l, mp.mid, long, mp.long, dir), horo: (h) => horoCurve(fig.horo, h.C), way: wayCurve };
    return { list: c, kind, G: geomOf(disc, GEOM[kind]), zoom: disc.zoom, W, H, to: mp.to, at: mp.at, curveOf, mid: mp.mid, reach: kind === 'H' ? far : 1.4 * far, step: walkOf(grp).step, stepPx: c.px, dashed: fig.dashed, arrows, penAt, ink };
  }
  function lookAgain() {
    if (shown) shown.looking = false;
    if (!shown || !shown.copies) return;
    // (told from the copy of the piece that lies in the middle by now: homeMotion)
    shown.again = true;
    const v = viewNow();
    if (!v.mp) { shown.again = false; return; }
    const c = copiesOf(v);
    tellOf(v);
    if (shown.many) litCopies.ready(manyOf(v, c));
    drawnKey = ''; deps.again?.();
  }
  /** A point of the hyperbolic plane one unit from x (any way). */
  const gone = (x) => { const p = onH(x), l = Math.hypot(p[0], p[1]); return lineAt('H', p, l > 1e-9 ? [-p[1] / l, p[0] / l, 0] : [1, 0, 0], 1); };
  /** A point on S^2 orthogonal to x. */
  const goneS = (x) => { const ref = Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; return unit3(cross3(x, ref)); };

  /** What the next picture asks of this one: keptFrame. */
  const tellOf = ({ grp, mp }) => { told = { grp, p: mp.toPic(grp.p0), home: mp.home }; };
  /** The generator's figure made, if it is not yet, and the view it is seen in, that came by `motion`: { grp, disc, W, H, dpr, mp (mapsOf; null: nothing to draw), under (underNow; null: no turn is lit), inPane (the pane has the marks of a turn's copies), penAt ((k) → how much larger than at zoom 1 it has its mirrors where a unit has k px: disc.js, markPen; 1 for a glide or a slide, of which it lays none), key (viewKey) }. */
  function viewNow(motion = null) {
    const m = deps.getModel(), d = deps.getDomain(shown?.row), grp = deps.getGroup(shown?.row), disc = deps.getDisc();
    const v = { grp, disc, W: canvas.clientWidth, H: canvas.clientHeight, dpr: density(), mp: null, under: null, inPane: !!deps.hasMarks?.(), penAt: () => 1, key: '' };
    if (!shown || !disc || !fits(m, d, grp)) return v;
    if (!shown.shapes || shown.grp !== grp) {
      shown.shapes = tcGenShapes(grp.kind, grp.p0, grp.faces, shown.M); shown.grp = grp; shown.copies = shown.lies = null; drawnKey = '';
      shown.fig = shown.shapes ? figureOf(grp.kind, onBand(m, grp.p0), shown.M, shown.shapes) : null;
    }
    v.mp = shown.shapes ? mapsOf(m, d, grp, disc, motion) : null;
    // (the mark lies as the pane's own mark of this point does, and turns with the surface)
    if (v.mp && shown.fig.centre && !shown.fig.near[2]) {
      const own = markHeadingAt(m, v.mp.toPic(shown.fig.centre), deps.getTheta ? deps.getTheta() : []);
      headFigure(shown.fig, own && v.mp.fromPic(own), grp.scale || 1);
      // (of its corners the uppermost, as it is lit: there the tails of a screw begin that has not one at each, as in the catalogue)
      shown.fig.near[2] = leastOf(cornersOf(grp.kind, shown.fig, shown.fig.order), (x) => v.mp.at(x)?.[1] ?? Infinity);
    }
    if (disc.markPen && shown.fig && !goesAlong(shown.fig)) v.penAt = disc.markPen;
    if (v.mp) v.key = `${viewKey(v.mp, grp, disc, v.W, v.H, v.dpr)}|${v.penAt()}`;
    if (v.mp && shown.fig.centre) { v.under = underNow(v); v.key += `${v.under.key}|${v.inPane}|${disc.litSize?.()?.(v.mp.toPic(v.mp.mid))}`; }
    return v;
  }

  /**
   * The lit generator over the page's picture of the time `now`, which came by `motion` (page-motion.js; null: it did not move, or
   * has no shutter). `rest`: the pattern is drawn sharp again after a motion, and so is this, though the view is the same.
   */
  function draw(now, motion = null, rest = true) {
    const v = viewNow(motion), { grp, disc, W, H, dpr, mp, penAt, key } = v; let again = false;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); drawnKey = ''; }
    if (!mp) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); last = null; held = null; told = null; stood = new Map(); drawnKey = ''; return; }
    tellOf(v);
    // (the picture under it moves by itself; this one is drawn again only where the view has changed)
    if (key === drawnKey && !(last && last.exposed && rest)) return;
    const kind = grp.kind, { shapes, fig } = shown;
    // (the shutter that the pattern under it went through: lit-exposure.js)
    const shutter = motion ? openShutter({
      kind, G: geomOf(disc, GEOM[kind]), was: seat.G, motion, pointAt: (x, y) => { const q = disc.toPoint(x, y); return q && q.p; },
      before: now - seat.t <= 60 ? seat.stepPx : 0, held: now - seat.t <= 60 && !!last && last.exposed, ground: deps.ground ? deps.ground() : 0.4, dpr,
    }) : null;
    // (the first picture that goes, by less than a hair, leaves many copies as they lie: that is as near as if they were laid anew, and the next one goes on from it. As at rest, with thousands of arrowheads, they took a picture's time and more, and those that crowd by the rim were thinned out for that one picture)
    const goes = !!shutter && (shutter.stepPx * shutter.steps >= shutter.goes || (now - seat.t <= 60 && seat.stepPx > 0));
    if (shutter && !goes && drawnKey && last && !last.exposed && manyIn(shown.copies)) { last = { ...last, sharpPx: 0, stepPx: shutter.stepPx, steps: shutter.steps, t: now - t0 }; return; }
    drawnKey = key;
    // (what has just gone out of the window still has the end of its way in it)
    const most = markMost(W, H), copy = copyLook(most), own = Object.fromEntries(Object.entries(OWN).map(([k, v]) => [k, v * most]));
    // (how large the pane has the marks of this kind; and how much wider than at zoom 1 it has a mirror along the trace t of one, at the widest: on a round chart that has been brought nearer some places of it in the window are asked for)
    const paneMark = fig.centre ? disc.litSize?.() : null, widest = penAt();
    const penOf = (t) => (widest === 1 || disc.euclidChart === 'plane' ? widest : Math.max(...t.rows.flatMap((r) => placesIn(r, W, H)).map(([x, y]) => { const q = disc.toPoint(x, y); return q && q.p ? penAt(1 / disc.unitAt(q.p)) : 1; }), 1));
    if (paneMark) own.mark = Math.max(own.mark, PAST * paneMark(mp.toPic(fig.centre)));
    const pad = Math.max(3 * most, 1.4 * own.mark) + (shutter ? Math.min(400, shutter.stepPx * shutter.steps) : 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const clip = overlayClipOf(kind, disc);
    ctx.save();
    applyOverlayClip(ctx, clip);
    try {
    const at = mp.at, ink = deps.ink ? deps.ink() : { home: '#ffffff', image: LIT_INK, halo: LIT_RIM };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);
    const peirceG = peirceGeomOf(kind, disc);
    const peirceSheet = peirceG ? sheetOf(peirceG.chartId) : null, peirceTiles = peirceG ? sheetCopies(peirceG, 2 * peirceSheet.reach) : null;
    const trace = (curve) => (curve ? traceCurve(curve, at, W, H, 20 + pad) : null);
    const reachE = mp.globe ? mp.lineReach : mp.reach;
    const lineOf = (l, dir = null) => {
      if (peirceG) {
        const pts = sampleSphereLinePts(l, 96).map(mp.toPic);
        return stampPeirceOverlayCurve(pts, true, peirceG, peirceTiles, W, H);
      }
      return trace(lineCurve(kind, l, mp.mid, kind === 'H' ? mp.lineFar : reachE, mp.long, dir));
    };
    const wallOf = (w) => {
      if (peirceG) {
        const raw = sampleSphereWallPts(w);
        return raw ? stampPeirceOverlayCurve(raw.map(mp.toPic), false, peirceG, peirceTiles, W, H) : null;
      }
      return trace(wallCurve(kind, w, mp.mid, kind === 'H' ? mp.lineFar : reachE, mp.long));
    };
    const anchoredLineArrows = (l, dir, spacingPx) => {
      if (!dir || (kind !== 'E' && kind !== 'H')) return null;
      // (the heads stand at whole periods from the point c0 of the line, whose direction there is u; sMid: where along it
      // the middle of the picture is; sgn: which way the generator goes)
      const period = arrowPeriod(kind, geomOf(disc, GEOM[kind]), disc.zoom, spacingPx), { from: c0, u, sgn, mid: sMid } = anchorOf(kind, l, dir, mp.mid), span = kind === 'E' ? 1.4 * reachE : mp.lineFar - 1e-6;
      const k0 = Math.ceil((sMid - span) / period), k1 = Math.floor((sMid + span) / period), out = [];
      const put = (k, p, q, part = 1) => {
        if (!p || p[0] < -2 * most || p[0] > W + 2 * most || p[1] < -2 * most || p[1] > H + 2 * most) return;
        // (which way the line goes there, by two points beside it: on the plane they are measured from q)
        const o = kind === 'E' ? q : c0, s0 = kind === 'E' ? 0 : k * period, pA = at(lineAt(kind, o, u, s0 - 1e-3)), pB = at(lineAt(kind, o, u, s0 + 1e-3));
        if (!pA || !pB) return;
        const vx = sgn * (pB[0] - pA[0]), vy = sgn * (pB[1] - pA[1]), vl = Math.hypot(vx, vy);
        if (vl > 1e-6) out.push({ v: p, x: p[0], y: p[1], ux: vx / vl, uy: vy / vl, part });
      };
      // (in a picture in motion those alone that stand apart, each the smaller the nearer it has its neighbours: lit-copies.js. There are few such lines, and so nearly all of their heads)
      if (shutter) { apartOn((k) => lineAt(kind, c0, u, k * period), at, k0, k1, CLOSE_PX, W, H, (k, p, q, by, near) => { const part = partOfHead(near, CLOSE_PX); if (part > 0.1) put(k, p, q, part); }); return out; }
      const stepK = arrowStep(k1 - k0 + 1, 96);
      for (let k = Math.ceil(k0 / stepK) * stepK; k <= k1; k += stepK) { const q = lineAt(kind, c0, u, k * period); put(k, at(q), q); }
      return out;
    };
    /** Arrowheads, `lists` = [{ list, alpha }…], a dark edge under them. Those of a moving picture go through the shutter all together. */
    const heads = (lists, size, edge) => {
      ctx.lineJoin = 'round';
      const drawn = lists.filter(({ list, alpha }) => list && list.length && eighth(alpha) > 0);
      for (const { list } of drawn) arrows += list.length;
      let still = drawn;
      if (shutter) {
        const stood = shutter.manyHeads(ctx, drawn.flatMap(({ list, alpha }) => list.map((h) => ({ ...h, h, v: h.v || [h.x, h.y], size: size * (h.part || 1), alpha: eighth(alpha) }))), { edge, core: ink.image, halo: ink.halo });
        still = [...new Set(stood.map((t) => t.alpha))].map((alpha) => ({ list: stood.filter((t) => t.alpha === alpha).map((t) => t.h), alpha }));
      }
      for (const { list, alpha } of still) drawHeads(ctx, ink, list, eighth(alpha), size, edge);
      ctx.globalAlpha = 1;
    };
    // (where each thing stands in this picture, and how far the ones drawn sharp went since the one before: what the page's
    //  meter of ghosts asks. A thing: the figure, or a copy of it)
    const here = new Map(), sharp = new Set();
    const placeOf = (of) => { let p = here.get(of); if (!p) here.set(of, (p = { at: [], rows: [] })); return p; };
    /** Rows of points stroked, under them a dark edge: `sets` = [{ of, rows, alpha }…], the edges of all of them first. */
    const stroke = (sets, width, edge, dash) => {
      const lap = dash ? dash[0] + dash[1] : 0, all = sets.map((t) => ({ ...t, rows: lap ? t.rows.map((r) => dashRow(r, W, H, lap)) : t.rows, alpha: eighth(t.alpha) })).filter((t) => t.alpha > 0 && t.rows.length), by = new Map();
      for (const t of all) placeOf(t.of).rows.push(...t.rows);
      for (const t of shutter ? shutter.lines(ctx, all, { width, edge, dash, core: ink.image, halo: ink.halo }) : all) {
        if (!t.part) sharp.add(t.of);
        if (!by.has(t.alpha)) by.set(t.alpha, []);
        by.get(t.alpha).push(...t.rows);
      }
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
        const a = eighth(t.alpha);
        if (!(a > 0)) continue;
        for (const row of t.rows) {
          const placed = polylineArrowPlacements(row, opts);
          for (const pl of placed) {
            if (avoid && avoid.some((q) => q && Math.hypot(pl.x - q[0], pl.y - q[1]) < 2 * most)) continue;
            if (!by.has(a)) by.set(a, []);
            by.get(a).push(pl);
          }
        }
      }
      heads([...by].map(([alpha, list]) => ({ list, alpha })), size, edge);
    };
    // A turn's centre is marked as crystallographers mark a point of its order (a lens, a triangle, a diamond,
    // a hexagon: marks.js, the pane's own marks). His notes of Fri 11 Dec 2026: 15:37, "use the crystallographic
    // symbol which shows the direction of rotation because I'm doing everything cyclically ... look at my polar
    // groups catalog"; 18:26, "the four-fold rotation is just a yellow dot with a circle ... the symbols should
    // indicate direction". (Until then: a dot in a ring.) What its tails say is by his word of Mon 28 Dec 2026, 12:39,
    // "catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with
    // the screw": none where the turn changes nothing, and else those of the catalogue's screw n over m, by how far the
    // turn takes the colors on (tc-group.js, riseOf). (Until then they pointed the way it goes, whatever it did.)
    // It lies on the surface as the pane's own mark there does, and turns with it: his note of Wed 23 Dec 2026, 17:29, "it's
    // always orienting in the same place. The orientation should be relative to the surface". (Until then a corner was up in every picture.)
    const n = fig.order, sphereG = kind === 'S' ? geomOf(disc, 'sphereGeom') : null;
    // (every chart shows the picture the way round that it is, and where the piece is told as its mirror image a mark is seen from its other side)
    const over = turnsOver(kind, mp.to), screw = ({ m = 0 }) => (over ? otherSide(n, m) : m);
    /** The two axes of the mark of `of` whose middle is at c on the canvas, the first along its heading; on a globe and in Lambert's
     *  disc foreshortened, as the pane's are. */
    const axesAt = ({ centre, near }, c) => {
      if (kind === 'S') { const p = mp.toPic(centre), h = headingAt('S', p, mp.toPic(near[2])), l = cross3(p, h); return sphereMarkAxes(sphereG, [h[0], l[0], p[0], h[1], l[1], p[1], h[2], l[2], p[2]], p); }
      const b = at(near[2]);
      return rotatedAxes(b ? Math.atan2(b[1] - c[1], b[0] - c[0]) : 0);
    };
    /** The mark as it is drawn at the vertex v: its tails laid out by its axes. */
    const markOf = (of, v, R, [a, b, c, d], alpha) => ({ of, v, x: v[0], y: v[1], R, m: screw(of), alpha, axes: [a, b, c, d], tails: turnTails(n, screw(of), 0, 0, R, 0).map((q) => q.map(([s, t]) => [v[0] + a * s + c * t, v[1] + b * s + d * t])) });
    /** The mark of `of`, a copy or the figure itself, at every place where the picture shows it. */
    const marksAt = (of, R, alpha = 1) => {
      if (peirceG) {
        const p = mp.toPic(of.centre);
        // (a knot of the sheet has two copies of the ball on it; an end of Mercator's strip is nowhere on it)
        const onBranch = onKnot(peirceG.chartId, p, 5e-5);
        if (onBranch && !peirceSheet.half) return [];
        const Z = peirceSheet.fromBall(p, [0, 0]), out = [], axes = axesAt(of);
        for (let ti = 0; ti < peirceTiles.length; ti++) {
          const tile = peirceTiles[ti];
          if (onBranch && !tile.even) continue;
          const mu = tile.u, nv = tile.v, sgn = tile.s;
          const sx = peirceG.cx + peirceG.S * (mu + sgn * Z[0] + peirceG.ox);
          const sy = peirceG.cy - peirceG.S * (nv + sgn * Z[1] + peirceG.oy);
          if (!(sx > -pad && sx < W + pad && sy > -pad && sy < H + pad)) continue;
          // (every other copy of the ball lies the other way up on its sheet)
          out.push(markOf(of, [sx, sy, p, sgn], R, axes.map((t) => sgn * t), alpha));
        }
        return out;
      }
      const c = at(of.centre);
      if (!c || !(c[0] > -pad && c[0] < W + pad && c[1] > -pad && c[1] < H + pad)) return [];
      return [markOf(of, c, R, axesAt(of, c), alpha)];
    };
    const sizeOf = (k) => (marked(n) ? k.R : k.R / OWN.mark);
    const paintMarks = (g, list, edge) => {
      const core = (k) => { g.beginPath(); appendSphereMark(g, n, k.x, k.y, sizeOf(k), k.axes); };
      const tail = (q) => { g.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) g.lineTo(q[i][0], q[i][1]); g.closePath(); };
      // (the dark edge under all of them, that of a mark in one stroke: it lets the picture through, and was twice as dark where a tail begins. Then the marks: each part filled by itself, so that no two cancel)
      g.strokeStyle = ink.halo; g.lineWidth = edge; g.fillStyle = ink.image;
      for (const k of list) { g.globalAlpha = k.alpha; core(k); for (const q of k.tails) tail(q); g.stroke(); }
      for (const k of list) { g.globalAlpha = k.alpha; core(k); g.fill(); for (const q of k.tails) { g.beginPath(); tail(q); g.fill(); } }
      g.globalAlpha = 1;
    };
    const marks = (list, edge) => {
      for (const k of list) placeOf(k.of).at.push([k.x, k.y]);
      const pieces = (k) => [...sphereMarkPieces(n, k.x, k.y, sizeOf(k), k.axes), ...k.tails.flatMap(tailPieces)];
      const inks = { edge, core: ink.image, halo: ink.halo }, stand = !shutter ? list : peirceG && list.length > MANY_MARKS ? shutter.manyMarks(ctx, list.map((k) => ({ ...k, alpha: eighth(k.alpha), k })), { ...inks, order: n, size: sizeOf({ R: 1 }) }).map((t) => t.k)
        : shutter.shapes(ctx, list.map((k) => ({ k, v: k.v, alpha: eighth(k.alpha), polys: () => pieces(k) })), inks).map((t) => t.k);
      for (const k of stand) sharp.add(k.of);
      if (stand.length) paintMarks(ctx, stand, edge);
    };
    const paintDot = (g, x, y, r, alpha) => { g.globalAlpha = alpha; g.beginPath(); g.arc(x, y, r + 2, 0, TAU); g.fillStyle = ink.halo; g.fill(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = ink.image; g.fill(); g.globalAlpha = 1; };
    const dot = (x, r, alpha = 1) => dotAt(at(x), r, alpha), dotAt = (c, r, alpha = 1) => {
      if (!c) return;
      const polys = () => [Array.from({ length: 12 }, (_, i) => [c[0] + r * Math.cos((i * TAU) / 12), c[1] + r * Math.sin((i * TAU) / 12)])];
      if (!shutter || shutter.shapes(ctx, [{ v: c, alpha, polys }], { edge: 4, core: ink.image, halo: ink.halo }).length) paintDot(ctx, c[0], c[1], r, alpha);
    };

    // -- the copies, under the generator itself
    const set = walkOf(grp), tally = { lines: 0, marks: 0, ways: 0, horos: 0 };
    const wantArrows = goesAlong(fig);
    if (set.walls.length) {
      const c = copiesOf(v, rest && !motion), sets = [], arrowSets = [];
      // (of a picture in motion hundreds of them are laid by a painter of their own; not of one that goes less than a hair, unless the one before went too)
      const flat = goes && kind !== 'S' && !mp.globe, many = shown.many = flat && manyIn(c);
      // (a wider line begins to go out where they stand as much farther apart. w: how wide)
      const wideOf = (t) => (t ? copyWidth(most, penOf(t)) : copy.width);
      const add = (of, t, px, what, oriented = false) => {
        const w = wideOf(t), alpha = t && t.long > 0 ? copyAlpha((px * copy.width) / w, 4, 13) : 0;
        if (alpha > 0.02) {
          sets.push({ of, rows: t.rows, alpha, w });
          if (oriented) arrowSets.push({ rows: t.rows, alpha });
          tally[what]++;
        }
      };
      const addGlobeLine = (of, t, gap, oriented) => {
        if (!t || !(t.long > 0)) return;
        const w = wideOf(t), bins = [[], [], [], []], mults = [0.07, 0.22, 0.55, 1.0], aRows = [];
        cutByGap(t.rows, mp.globe, (gap * copy.width) / w, bins, oriented ? aRows : null);
        let any = false;
        for (let bi = 0; bi < 4; bi++) if (bins[bi].length) { sets.push({ of, rows: bins[bi], alpha: COPY.alpha * mults[bi], w }); any = true; }
        if (aRows.length) arrowSets.push({ rows: aRows, alpha: COPY.alpha });
        if (any) tally.lines++;
      };
      const anchoredCopyArrows = [];
      if (many) {
        const laid = litCopies.layLines(ctx, shutter, manyOf(v, c, ink));
        for (const k of ['lines', 'ways', 'horos']) tally[k] += laid[k];
        arrows += laid.arrows;
      } else if (fig.wall) {
        for (const w of c.walls || []) {
          const t = wallOf(w);
          // (one that is told by its two ends has no size: it comes up by how much of it is in the window)
          if (t) add(w, t, t.size > 0 ? set.step * t.size : (Math.min(13, t.long) * wideOf(t)) / copy.width, 'lines');
        }
      } else {
        for (let i = 0; i < c.lines.length; i++) {
          const l = c.lines[i], dir = c.lineDirs ? c.lineDirs[i] : null, t = lineOf(l, dir);
          if (t && mp.globe && l.gap > 0) addGlobeLine(l, t, l.gap, wantArrows && !!dir);
          else if (t) {
            const useAnchored = wantArrows && !!dir && (kind === 'E' || kind === 'H');
            add(l, t, (kind === 'E' ? l.gap || 1e9 : set.step) * t.size, 'lines', wantArrows && !!dir && !useAnchored);
            if (useAnchored) {
              const px = (kind === 'E' ? l.gap || 1e9 : set.step) * t.size;
              const alpha = t.long > 0 ? copyAlpha(px, 4, 13) : 0;
              if (alpha > 0.02) anchoredCopyArrows.push({ list: anchoredLineArrows(l, dir, COPY.spacing), alpha });
            }
          }
        }
      }
      if (!many) for (const h of c.horos) { const t = trace(horoCurve(fig.horo, h.C)); add(h, t, t.long / 3, 'horos', true); }
      if (!many) for (const w of c.ways) { const t = trace(wayCurve(w)); add(w, t, t.long, 'ways', true); }
      for (const w of [...new Set(sets.map((t) => t.w))].sort((a, b) => a - b)) stroke(sets.filter((t) => t.w === w), w, copy.edge, fig.dashed ? copy.dash : null);
      if (arrowSets.length) arrowheads(arrowSets, copy.head, copy.headEdge, { spacing: COPY.spacing, minLen: 16, edgeMargin: 12 });
      heads(anchoredCopyArrows, copy.head, copy.headEdge);
      // (marks closer together than this would cover the picture: the more of them, the smaller and the paler)
      const list = [], crowd = Math.max(mp.globe ? 9 : Math.max(16, Math.sqrt((W * H) / (0.8 * MOST))), 1.1 * c.least);
      const refPx = c.px > 1 ? Math.max(28, c.px) : 0, radius = (px) => (refPx > 0 ? markLocalRadius(px, refPx, 0.2, { maxR: copy.mark, fadeLo: 0, fadeHi: 0.1 }).r : Math.min(copy.mark, 0.2 * px));
      // (of the hundreds that there are in a picture in motion those few are looked at that it shows)
      // (how far a mark's own point stands from its centre: at every copy as far as here, and far round a tube's ring its numbers there no longer say it)
      const apart = fig.near ? Math.max(1e-9, gapOf(kind, fig.centre, fig.near[0])) : 1;
      const of = flat && c.marks[0]?.near?.[2] ? { list: c.marks, apart, kind, G: geomOf(disc, GEOM[kind]), W, H, to: mp.to, at, step: set.step, least: crowd, look: { order: n, core: sizeOf({ R: 1 }), edge: 2.6, screw }, ink } : null, seen = of && litCopies.marksIn(shutter, of);
      // (what the pane has laid is as strong as its marks are, and left to it, all but the tails. But where its marks are specks, those of a wallpaper that is seen from farther off and those about the middle of the inverted plane, a copy is laid over them: from a fifth larger than they are on, and by and by as large as it is
      // elsewhere. Until Tue 29 Dec 2026 nothing was, for a day: at three times the zoom 3 of the 30 copies of the 4 of 442 were seen there)
      const specks = !!paneMark && (disc.euclidChart === 'plane' || disc.euclidChart === 'inverted');
      /** How the copy k is laid where a step is `px` long, of the strength `alpha`: { R, alpha }; R 0: it is left to the pane. No smaller than the pane's own mark of it; and over that always as strong as that is, so that the two are one, and it goes out by its size. */
      const layAs = (k, px, alpha) => {
        const r = radius(px), p = paneMark ? paneMark(mp.toPic(k.centre)) : 0;
        if (!v.inPane || screw(k)) return { R: Math.max(r, p), alpha: v.inPane ? (MARK_FILL / COPY.alpha) * alpha : alpha };
        const more = specks ? (alpha / COPY.alpha) * (p > 0 ? smoothstep(1.2, 1.8, r / p) : 1) : 0;
        return { R: more > 0 ? lerp(p, r, more) : 0, alpha: MARK_FILL };
      };
      if (seen && seen.length > MANY_MARKS) {
        const left = seen.map((t) => ({ ...t, ...layAs(c.marks[t.i], t.px, t.alpha) })).filter((t) => t.R > 0);
        if (left.length) litCopies.layMarks(ctx, shutter, left, of);
        tally.marks = seen.length; placeOf(c).at = seen.map((t) => [t.x, t.y]);
      }
      else for (const k of seen ? seen.map((t) => c.marks[t.i]) : c.marks) {
        const s = at(k.centre), q = s && k.near ? at(k.near[0]) : null;
        if (!s && !peirceG) continue;
        const px = peirceG ? peirceG.S * set.step * 0.7 : (q ? (set.step * Math.hypot(q[0] - s[0], q[1] - s[1])) / apart : 1e9);
        const alpha = copyAlpha(px, crowd, 1.8 * crowd);
        if (!(alpha > 0.02)) continue;
        const { R, alpha: strong } = layAs(k, px, alpha), ms = marksAt(k, R, strong);
        tally.marks += ms.length;
        if (R > 0) list.push(...ms); else placeOf(k).at.push(...ms.map((t) => [t.x, t.y]));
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
    /** So long a dash and so long a gap, px; and round a tube's ring as near to that as closes. */
    const dashOf = (on, off) => { const G = kind === 'H' ? geomOf(disc, 'hypGeom') : null, k = G && isRingGeom(G) ? (evenlyRound(G, (on + off) / G.S) * G.S) / (on + off) : 1; return [k * on, k * off]; };
    const lay = (t, dash = null, width = own.line) => { if (t) { long += t.long; stroke([{ of: fig, rows: t.rows, alpha: 1 }], Math.max(width, PAST * penOf(t) * mirrorPen(false, most)), 3, dash); } };
    if (fig.way) {
      // (a slide of the plane has no line of its own: the step it takes is shown, from the piece's point to its copy)
      const t = trace(wayCurve(fig.way));
      lay(t);
      if (t) arrowheads([{ rows: t.rows, alpha: 1 }], own.stepHead, 3.0, { spacing: 160, minLen: 12, edgeMargin: 4.4 * most }, [at(fig.way[0]), at(fig.way[1])]);
      dot(fig.way[0], own.dot); dot(fig.way[1], own.dot);
    } else if (fig.horo) {
      // (a turn about a point at infinity: the curve round that point along which it moves the surface, the step it
      // takes on it between two dots. Until Sat 12 Dec 2026 such a generator drew nothing.)
      const t = trace(horoCurve(fig.horo));
      lay(t);
      if (t) arrowheads([{ rows: t.rows, alpha: 1 }], own.head, 2.8, { spacing: 80, minLen: 14, edgeMargin: 3.2 * most }, [o, e]);
      const midStep = o && e && Math.hypot(e[0] - o[0], e[1] - o[1]) >= 10
        ? trace(wayCurve([grp.p0, shapes.to])) : null;
      if (midStep && arrows === 0) arrowheads([{ rows: midStep.rows, alpha: 1 }], own.head, 2.8, { minLen: 8, midOnly: true });
      dot(grp.p0, own.dot); dot(shapes.to, own.dot);
    } else if (fig.wall) {
      const t = wallOf(fig.wall);
      lay(t, null, own.wall);
    } else if (fig.line) {
      const t = lineOf(fig.line, fig.lineDir);
      lay(t, fig.dashed ? dashOf(1.8 * most, 1.4 * most) : null);
      if (t && wantArrows && fig.lineDir) {
        if (kind === 'E' || kind === 'H') heads([{ list: anchoredLineArrows(fig.line, fig.lineDir, 85), alpha: 1 }], own.head, 2.8);
        else arrowheads([{ rows: t.rows, alpha: 1 }], own.head, 2.8, { spacing: 85, minLen: 16 });
      }
    }
    const ownMarks = fig.centre ? marksAt(fig, own.mark, 1) : [];
    if (ownMarks.length) marks(ownMarks, 4.5);
    else if (fig.centre && peirceG && !peirceSheet.half && onKnot(peirceG.chartId, mp.toPic(fig.centre), 5e-5)) {
      // (a turn about the axis of Mercator's strip: its centre is nowhere on the strip, which slides by it. The step it
      // takes is shown, as of a slide of the plane, from the piece's point to its copy; a half turn goes neither way)
      const t = stampPeirceOverlayCurve(shapes.path.map(mp.toPic), false, peirceG, peirceTiles, W, H);
      lay(t);
      if (t) {
        const ends = t.rows.flatMap((r) => [r[0], r[r.length - 1]]);
        if (n >= 3) arrowheads([{ rows: t.rows, alpha: 1 }], own.stepHead, 3.0, { spacing: 160, minLen: 12, edgeMargin: 4.4 * most }, ends);
        for (const c of ends) dotAt(c, own.dot);
      }
    }
    const mark = ownMarks[0] || null;
    // (of many things some forty, evenly: the way of one takes a few hundred steps of reckoning. A mark is held against the nearest that was lit in the picture
    // before, as an eye does: when the surface's own piece is told anew under Play the generator's own mark is at the place of another copy, which stood there)
    let sharpPx = 0, i = 0;
    const every = Math.ceil(sharp.size / 40), were = [...stood.values()].flatMap((p) => p.at);
    for (const of of sharp) if (i++ % every === 0 && stood.has(of)) sharpPx = Math.max(sharpPx, wentPx({ at: were, rows: stood.get(of).rows }, here.get(of)));
    stood = here;
    // (a turn's copies that the pane has laid went through its shutter with the pattern: a sharp picture has to follow those as well)
    last = { sharpPx, exposed: !!shutter && (shutter.laid() || (v.inPane && goes && tally.marks > 0)), stepPx: shutter ? shutter.stepPx : 0, steps: shutter ? shutter.steps : 0, at: o, to: e, type: shapes.what.type, t: now - t0, long, arrows, copies: tally, mark: mark ? { order: n, m: mark.m, sense: n >= 3 ? (over ? -fig.sense : fig.sense) : 0, tails: mark.tails.length, x: mark.x, y: mark.y, r: mark.R, turn: Math.atan2(mark.axes[1], mark.axes[0]) } : null };
    held = kind === 'H' && (long > 0 || mark) ? { grp, at: PLACES.map(([x, y]) => [x * W, y * H, mp.back([x * W, y * H])]), deep: !!geomOf(disc, 'hypGeom')?.deep, stayed } : null;
    again = !!stayed && !held;
    } finally {
      ctx.restore();
    }
    if (again) { drawnKey = ''; told = null; draw(now, motion, rest); }     // (it has gone out of the picture: another one)
  }

  /**
   * A generator that has just been pointed at: its copies are found in the slack after one picture, and all of it is drawn
   * in the slack after the next. The base picture leaves its marks out from then on (omitFilter), not a picture before.
   * Until 23 Dec 2026 a row's entry did both inside a picture's own callback, 3 to 9 ms of it for ∗642 on an M4.
   */
  function first() {
    if (!shown || shown.drawn) return false;
    if (!shown.copies) { const v = viewNow(); if (v.mp && walkOf(v.grp).walls.length) { copiesOf(v); return true; } }
    draw(nowMs(), way);
    shown.drawn = true;
    deps.onChange?.();
    return false;
  }
  /**
   * The page has drawn a picture of the pattern, of the time t, that came by `motion`, or sharp again after one (`rest`: draw):
   * what is lit is drawn over it. → does it stand exposed? Then a sharp picture has to follow. (A row that is not drawn after six
   * pictures is drawn in the next: on a screen of 120 Hz a print that takes all of its time leaves no slack, loop.js)
   *
   * Until 24 Dec 2026 the overlay asked the browser for frames itself. The page draws its pictures ahead, in the task after
   * the browser's callbacks (ahead.js), so on a screen of 120 Hz, his iPad's, the lit marks were one picture behind the
   * pattern at every other refresh: at 18 px a picture two marks for one (his note of Wed 23 Dec 2026, 17:29).
   */
  function frame(t, motion = null, rest = false) {
    if (!shown) return false;
    way = motion;
    if (shown.drawn) draw(t, motion, rest); else if (++shown.waited > 6) while (first());
    const m = deps.getModel(), disc = deps.getDisc();
    seat = { G: m && disc && GEOM[m.kind] ? geomOf(disc, GEOM[m.kind]) : null, t, stepPx: motion && last ? last.stepPx : 0 };
    return !!(last && last.exposed);
  }
  function show(M, look = {}) {
    if (!M) { hide(); return; }
    if (shown && shown.M.length === M.length && shown.M.every((x, i) => x === M[i]) && shown.row === !!look.row && shown.fillHome === look.fillHome && shown.fillImage === look.fillImage) return;
    shown = { M: Array.from(M), row: !!look.row, shapes: null, fig: null, copies: null, grp: null, drawn: false, waited: 0, fillHome: look.fillHome, fillImage: look.fillImage };
    drawnKey = ''; way = null; held = null; told = null; seat = { G: null, t: -Infinity, stepPx: 0 };
    t0 = nowMs();
    canvas.hidden = false;
    deps.defer?.(first);
  }
  function hide() {
    if (!shown) return;
    shown = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
    last = null; stood = new Map();
    deps.onChange?.();
  }

  /**
   * Filter descriptor for omitting the currently highlighted generator (and its group copies) from base G-layer marks.
   */
  function omitFilter() {
    if (!shown || !shown.drawn) return null;
    const m = deps.getModel(), d = deps.getDomain(shown.row), grp = deps.getGroup(shown.row);
    if (!fits(m, d, grp)) return null;
    const kind = grp.kind;
    if (!omitCache || omitCache.grp !== grp || omitCache.M !== shown.M) {
      omitCache = { grp, M: shown.M, omit: createGenOmit(kind, grp, shown.M, shown.fig?.wall) };
    }
    const omit = omitCache.omit;
    if (!omit) return null;
    const P = deps.picToDom(m, d);
    return P ? { key: omit.key, omit, fromMat: fromPicture(kind, m, d, P) } : null;
  }
  return {
    show, hide, frame, isOn: () => !!shown, carry, omitFilter,
    /**
     * What the last picture had of the lit generator, or null where nothing is lit. For the meter of ghosts (pattern-ghost.js)
     * and the loop: how far, px, what of it was drawn sharp went since the picture before, and whether any of it was exposed.
     */
    drew: () => (shown && last ? { sharpPx: last.sharpPx, exposed: last.exposed } : null),
    /**
     * For the checks: whether a generator is drawn, of what kind, and where its piece's point and that point's copy
     * stand on the canvas; `mark`: its own mark, the screw `order` over `m` as it is drawn, with so many `tails`, `r` its radius, `sense` the way round that the generator goes there, `turn` the way that the mark lies, radians; `long`: how many px of its own line are
     * in the picture; `copies`: how many of its copies are drawn, by kind (of a turn's marks those so large as to be drawn here, though the pane may have laid them); `steps`: how long the last picture was exposed, in
     * steps of it (0: not at all).
     */
    state: () => ({
      on: !!shown, type: last ? last.type : null, at: last && last.at ? last.at.slice(0, 2) : null, to: last && last.to ? last.to.slice(0, 2) : null,
      mark: last && last.mark ? { ...last.mark } : null, long: last ? last.long : 0, arrows: last ? last.arrows : 0, copies: last ? { ...last.copies } : null, steps: last ? last.steps : 0,
    }),
  };
}
