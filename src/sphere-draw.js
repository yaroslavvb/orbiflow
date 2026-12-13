// sphere-draw.js — 2D canvas renderers for Stereographic and Peirce Quincuncial spherical charts.
// Handles every print (Voronoi chainmail, Pebbles, Rings, Ripples, Commas, Weave, Kagome, Fluid/Jets overlay),
// mirrors, antipodal glides, crystallographic marks, ring badges, and feature pills.

import {
  PEIRCE_K, PEIRCE_TILE, PEIRCE_PERIOD,
  s2ToPeirce, peirceConformalScale, peirceLiftCurve, peirceLiftNext, peirceVisibleTiles,
  projectSphereInto, sphereScaleAt, markAngleSphere,
} from './sphere-chart.js';
import { markShape, markRadius, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FADE, MARK_BADGE_R } from './marks.js';
import { sphereMarkAxes, rotatedAxes, appendSphereMark } from './sphere-marks.js';
import { mixHex, drawNamePill, recordMarkStat, EDGE_MIN } from './disc-paint-2d.js';
import { pathOn } from './ink-pen.js';

/**
 * The colour a figure of the sphere's commas is painted in: its own, or darkened towards the theme's edge colour.
 */
export const edgeOf = (col, isEdge, edge) => (isEdge ? mixHex(col, edge, 0.62) : col);

const TAU = 2 * Math.PI;
const K0_PEIRCE = Math.SQRT1_2;
const _projTmp = [0, 0, 0];

/**
 * Stroke the crisp spherical disc rim and, for the Projective disc (`projdisc`),
 * draw compact same-sense antipodal chevrons at 12 o'clock (+x) and 6 o'clock (-x).
 */
export function drawSphereDiscRim(ctx, cx, cy, Rpx, dark, antipodalArrows = false) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, Rpx, 0, TAU);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = dark ? '#5d6b68' : '#7d8a87';
  ctx.stroke();
  if (antipodalArrows) {
    const tip = 3.0;
    const back = 2.0;
    const wing = 3.2;
    ctx.beginPath();
    // Top (12 o'clock) pointing right (+x)
    ctx.moveTo(cx - back, cy - Rpx - wing);
    ctx.lineTo(cx + tip, cy - Rpx);
    ctx.lineTo(cx - back, cy - Rpx + wing);
    // Bottom (6 o'clock) pointing left (-x) — same sense around boundary circle
    ctx.moveTo(cx + back, cy + Rpx - wing);
    ctx.lineTo(cx - tip, cy + Rpx);
    ctx.lineTo(cx + back, cy + Rpx + wing);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = dark ? '#8ca09b' : '#566460';
    ctx.stroke();
  }
  ctx.restore();
}

export function projectSphereCompat(G, p, out) {
  if (G.chartId === 3) {
    const den = Math.max(1e-6, 1 + p[2]);
    const k = G.Rpx / den;
    out[0] = G.cx + k * p[0];
    out[1] = G.cy - k * p[1];
    out[2] = k;
    return out;
  }
  if (G.chartId === 4) {
    const den = Math.sqrt(Math.max(1e-12, 2 * (1 + p[2])));
    const k = G.Rpx / den;
    out[0] = G.cx + k * p[0];
    out[1] = G.cy - k * p[1];
    out[2] = G.Rpx * 0.5;
    return out;
  }
  return projectSphereInto(G, p, out);
}

export function scaleSphereCompat(G, p) {
  if (G.chartId === 3) return G.Rpx / Math.max(1e-4, 1 + Math.max(0, p[2]));
  if (G.chartId === 4) return G.Rpx * 0.5;
  return sphereScaleAt(G, p);
}

export function markAngleSphereCompat(G, T, p) {
  if (G.chartId === 3 || G.chartId === 4) {
    const v0 = T ? T[0] : 1, v1 = T ? T[3] : 0, v2 = T ? T[6] : 0;
    const w = (G.chartId === 4 ? 2 : 1) * (1 + p[2]);
    return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
  }
  return markAngleSphere(G, T, p);
}

// Smooth C^infinity saturation on conformal ribbon scale so ribbons stay conformal across tiles
// without ballooning or self-intersecting at Peirce branch points or stereographic corners.
function softConformalScale(k, k0, rMax) {
  const r = k / k0;
  if (r <= 1) return k;
  const span = rMax - 1;
  return k0 * (1 + span * Math.tanh((r - 1) / span));
}

export const xform3 = (M, q) => [
  M[0] * q[0] + M[1] * q[1] + M[2] * q[2],
  M[3] * q[0] + M[4] * q[1] + M[5] * q[2],
  M[6] * q[0] + M[7] * q[1] + M[8] * q[2],
];

export const xformMat3 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];

export const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function sampleArcS2(q, tVec, angHalf, N = 10) {
  const pts = new Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = -angHalf + (2 * angHalf * i) / N;
    const ca = Math.cos(a), sa = Math.sin(a);
    pts[i] = [ca * q[0] + sa * tVec[0], ca * q[1] + sa * tVec[1], ca * q[2] + sa * tVec[2]];
  }
  return pts;
}

/**
 * Resolve spherical Kagome crossings (including multi-way vertices) into over-crossing patches.
 * `acceptQ(q)` returns truthy if `q` is visible in the current chart; `onPatch(band, q, tVec, near, bUnder, sinCross)` emits the patch.
 */
export function forEachSphereKagomePatch(bands, crossings, viewS, { bothHemispheres = false, acceptQ = null }, onPatch) {
  const viewNormals = bands.map((b) => norm3(xform3(viewS, b.n)));
  const vertexDone = [];
  const signs = bothHemispheres ? [1, -1] : [1];
  for (const cr of crossings) {
    const qBase = xform3(viewS, cr.p);
    for (const sgn of signs) {
      let q = [sgn * qBase[0], sgn * qBase[1], sgn * qBase[2]];
      if (!bothHemispheres && q[2] < 0) q = [-q[0], -q[1], -q[2]];
      if (acceptQ && !acceptQ(q)) continue;
      const near = [];
      for (let bi = 0; bi < bands.length; bi++) {
        const nv = viewNormals[bi];
        if (Math.abs(q[0] * nv[0] + q[1] * nv[1] + q[2] * nv[2]) < 0.045) near.push(bi);
      }
      let winBand, sinCross = 1, bUnder = null;
      if (near.length >= 3) {
        if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
        vertexDone.push(q);
        winBand = bands[near[0]];
      } else {
        if (cr.over > cr.under) continue;
        winBand = bands[cr.over];
        bUnder = bands[cr.under];
        const na = viewNormals[cr.over], nb = viewNormals[cr.under];
        const cxv = na[1] * nb[2] - na[2] * nb[1], cyv = na[2] * nb[0] - na[0] * nb[2], czv = na[0] * nb[1] - na[1] * nb[0];
        sinCross = Math.max(0.22, Math.hypot(cxv, cyv, czv));
      }
      const nv = viewNormals[winBand.index];
      const tx0 = nv[1] * q[2] - nv[2] * q[1];
      const ty0 = nv[2] * q[0] - nv[0] * q[2];
      const tz0 = nv[0] * q[1] - nv[1] * q[0];
      const tl = Math.hypot(tx0, ty0, tz0);
      if (!(tl > 1e-6)) continue;
      onPatch(winBand, q, [tx0 / tl, ty0 / tl, tz0 / tl], near.length >= 3 ? near : null, bUnder, sinCross);
    }
  }
}

export function paintSphereMarksFlush(ctx, { hasDots, ringBadges, ink, ground, alpha, colors }) {
  if (hasDots) { ctx.fillStyle = ink; ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = 1; }
  for (const b of ringBadges) {
    ctx.save();
    ctx.transform(...b.axes, b.x, b.y);
    markBadge(ctx, b.n, 0, 0, b.r, colors ? (colors[b.f] || ink) : ink, ground);
    ctx.restore();
  }
}

/**
 * Clip an S^2 polyline (in view space) against `pz >= zCut`, returning contiguous runs.
 */
export function clipS2Runs(w, closed, zCut = 0) {
  const m = w.length;
  if (m < 2) return [];
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    if (w[i][2] >= zCut) anyIn = true; else allIn = false;
  }
  if (!anyIn) return [];
  if (allIn) return [{ pts: w, closed }];
  const runs = [];
  let cur = null;
  const total = closed ? m : m - 1;
  const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut));
  const cutPt = (a, b) => {
    const t = (zCut - a[2]) / (b[2] - a[2]);
    const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
    const l = Math.hypot(ix, iy) || 1;
    return [(ix / l) * rXY, (iy / l) * rXY, zCut];
  };
  for (let i = 0; i < total; i++) {
    const a = w[i], b = w[(i + 1) % m];
    const inA = a[2] >= zCut, inB = b[2] >= zCut;
    if (!inA && !inB) {
      if (cur) { runs.push({ pts: cur, closed: false }); cur = null; }
      continue;
    }
    if (inA && inB) {
      if (!cur) cur = [a];
      cur.push(b);
    } else if (!inA && inB) {
      cur = [cutPt(a, b), b];
    } else {
      const p1 = cutPt(a, b);
      if (!cur) cur = [a];
      cur.push(p1);
      runs.push({ pts: cur, closed: false });
      cur = null;
    }
  }
  if (cur && cur.length >= 2) {
    if (closed && runs.length > 0 && w[0][2] >= zCut) {
      const first = runs[0].pts;
      cur.pop();
      runs[0].pts = cur.concat(first);
    } else {
      runs.push({ pts: cur, closed: false });
    }
  }
  return runs;
}

// Subdivide long geodesic steps on S^2 (e.g. 2-point mirror segments) so curves render smoothly in conformal charts.
function refineS2(pts, M, closed, maxCos = 0.992) {
  const m = pts.length;
  const src = new Array(m);
  for (let i = 0; i < m; i++) src[i] = M ? xform3(M, pts[i]) : pts[i];
  const out = [];
  const total = closed ? m : m - 1;
  const emit = (a, b, depth) => {
    const dp = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (depth < 4 && dp < maxCos && dp > -0.999) {
      const mid = norm3([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      emit(a, mid, depth + 1);
      emit(mid, b, depth + 1);
      return;
    }
    out.push(b);
  };
  out.push(src[0]);
  for (let i = 0; i < total; i++) {
    emit(src[i], src[(i + 1) % m], 0);
  }
  if (closed && out.length > 1) out.pop();
  return out;
}

// Reusable scratch buffers for zero-GC ribbon construction
let rbLx = new Float64Array(256), rbLy = new Float64Array(256);
let rbRx = new Float64Array(256), rbRy = new Float64Array(256);
let scX = new Float64Array(256), scY = new Float64Array(256), scH = new Float64Array(256);

function ensureScratch(n) {
  if (rbLx.length < n) {
    const cap = Math.max(n + 64, rbLx.length * 2);
    rbLx = new Float64Array(cap); rbLy = new Float64Array(cap);
    rbRx = new Float64Array(cap); rbRy = new Float64Array(cap);
    scX = new Float64Array(cap); scY = new Float64Array(cap); scH = new Float64Array(cap);
  }
}

/**
 * Append a conformal variable-width filled ribbon strip to `path` from screen polyline (xs, ys)
 * with per-vertex half-widths `hs`.
 *   closed     : closed loop -> outer rail + reversed inner rail (seamless nonzero annulus)
 *   cyclicEnds : open periodic wave whose start and end meet seamlessly across tiles
 */
function traceRibbon(path, xs, ys, hs, n, closed, cyclicEnds = false) {
  if (n < 2) return false;
  ensureScratch(n);
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    let iPrev, iNext;
    if (closed) {
      iPrev = i === 0 ? n - 1 : i - 1;
      iNext = i + 1 === n ? 0 : i + 1;
    } else if (cyclicEnds) {
      iPrev = i === 0 ? n - 2 : i - 1;
      iNext = i + 1 === n ? 1 : i + 1;
    } else {
      iPrev = i === 0 ? 0 : i - 1;
      iNext = i + 1 === n ? n - 1 : i + 1;
    }
    let tx0 = 0, ty0 = 0, tx1 = 0, ty1 = 0;
    if (i > 0 || closed || cyclicEnds) {
      const a = closed ? iPrev : (i === 0 ? n - 2 : i - 1);
      const b = closed ? i : (i === 0 ? n - 1 : i);
      const dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.hypot(dx, dy);
      if (l > 1e-6) { tx0 = dx / l; ty0 = dy / l; }
    }
    if (i < n - 1 || closed || cyclicEnds) {
      const a = closed ? i : (i === n - 1 ? 0 : i);
      const b = closed ? iNext : (i === n - 1 ? 1 : i + 1);
      const dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.hypot(dx, dy);
      if (l > 1e-6) { tx1 = dx / l; ty1 = dy / l; }
    }
    let nx, ny;
    const h = hs[i];
    if (tx0 === 0 && ty0 === 0) {
      if (tx1 === 0 && ty1 === 0) { nx = 0; ny = 1; }
      else { nx = -ty1; ny = tx1; }
    } else if (tx1 === 0 && ty1 === 0) {
      nx = -ty0; ny = tx0;
    } else {
      const n0x = -ty0, n0y = tx0, n1x = -ty1, n1y = tx1;
      const mx = n0x + n1x, my = n0y + n1y, ml = Math.hypot(mx, my);
      if (ml > 1e-4) {
        const bx = mx / ml, by = my / ml;
        const dot = bx * n0x + by * n0y;
        const miter = dot > 0.55 ? 1 / dot : 1.5;
        nx = bx * Math.min(1.5, miter);
        ny = by * Math.min(1.5, miter);
      } else {
        nx = n0x; ny = n0y;
      }
    }
    rbLx[i] = xs[i] + nx * h; rbLy[i] = ys[i] + ny * h;
    rbRx[i] = xs[i] - nx * h; rbRy[i] = ys[i] - ny * h;
  }
  if (segCount < 1) return false;
  if (closed) {
    path.moveTo(rbLx[0], rbLy[0]);
    for (let i = 1; i < n; i++) path.lineTo(rbLx[i], rbLy[i]);
    path.closePath();
    path.moveTo(rbRx[n - 1], rbRy[n - 1]);
    for (let i = n - 2; i >= 0; i--) path.lineTo(rbRx[i], rbRy[i]);
    path.closePath();
  } else {
    path.moveTo(rbLx[0], rbLy[0]);
    for (let i = 1; i < n; i++) path.lineTo(rbLx[i], rbLy[i]);
    for (let i = n - 1; i >= 0; i--) path.lineTo(rbRx[i], rbRy[i]);
    path.closePath();
  }
  return true;
}

function clipStereoRuns(pts, M, closed, zCut) {
  if (!pts || pts.length < 2) return [];
  return clipS2Runs(refineS2(pts, M, closed, 0.992), closed, zCut);
}

function traceStereoFill(path, pts, M, flip, half, G, roundOutline, wantRound = false, stats = null, zCutOverride = undefined) {
  if (!pts || pts.length < 3) return false;
  let w = refineS2(pts, M, true, 0.992);
  // Normalize winding to CCW around interior on S^2 (point collars & commas are CCW when !flip; band fills when flip)
  const reverse = (half > 0) !== !!flip;
  if (reverse) w = w.slice().reverse();

  const m = w.length;
  const zCut = zCutOverride !== undefined ? zCutOverride : G.zCut;
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    if (w[i][2] >= zCut) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  const { cx, cy, S, Rpx, rVis } = G;
  const scale = (G.chartId === 3 || G.chartId === 4) ? Rpx : S;
  if (allIn) {
    ensureScratch(m);
    let area2 = 0, uPrev = 0, vPrev = 0, u0 = 0, v0 = 0;
    for (let i = 0; i < m; i++) {
      projectSphereCompat(G, w[i], _projTmp);
      scX[i] = _projTmp[0];
      scY[i] = _projTmp[1];
      const u = (scX[i] - cx) / scale;
      const v = -(scY[i] - cy) / scale;
      if (i === 0) { u0 = u; v0 = v; }
      else area2 += uPrev * v - u * vPrev;
      uPrev = u;
      vPrev = v;
    }
    area2 += uPrev * v0 - u0 * vPrev;
    if (area2 < 0) {
      // Polygon encloses the antipodal south pole (0, 0, -1): add CCW outer circle so nonzero fills the exterior
      const R = G.chartId === 4 ? Rpx * 1.02 : S * (rVis + 0.25);
      const N = 48;
      for (let i = 0; i < N; i++) {
        const a = (TAU * i) / N;
        const px = cx + R * Math.cos(a), py = cy - R * Math.sin(a);
        if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
      }
      path.closePath();
      for (let i = 0; i < m; i++) {
        if (i === 0) path.moveTo(scX[i], scY[i]); else path.lineTo(scX[i], scY[i]);
      }
      path.closePath();
      if (stats) stats.plain++;
      return true;
    }
    if (wantRound && roundOutline) {
      roundOutline(path, scX, scY, m);
      if (stats) stats.round++;
    } else {
      for (let i = 0; i < m; i++) {
        if (i === 0) path.moveTo(scX[i], scY[i]); else path.lineTo(scX[i], scY[i]);
      }
      path.closePath();
      if (stats) stats.plain++;
    }
    return true;
  }

  // Partially clipped against z >= zCut: Sutherland-Hodgman with smooth CCW boundary arcs along r = rVis
  const clipped = [];
  const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut));
  const cutPt = (a, b) => {
    const t = (zCut - a[2]) / (b[2] - a[2]);
    const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
    const l = Math.hypot(ix, iy) || 1;
    return [(ix / l) * rXY, (iy / l) * rXY, zCut];
  };
  let prevExit = null;
  let firstEntry = null;
  const pushBoundaryArc = (fromP, toP) => {
    const a0 = Math.atan2(fromP[1], fromP[0]);
    const a1 = Math.atan2(toP[1], toP[0]);
    let da = ((a1 - a0) % TAU + TAU) % TAU;
    if (da > 1e-4 && da < TAU - 1e-4) {
      const steps = Math.max(1, Math.ceil(da / 0.18));
      for (let s = 1; s < steps; s++) {
        const a = a0 + (da * s) / steps;
        clipped.push([rXY * Math.cos(a), rXY * Math.sin(a), zCut]);
      }
    }
  };
  for (let i = 0; i < m; i++) {
    const a = w[i], b = w[(i + 1) % m];
    const inA = a[2] >= zCut, inB = b[2] >= zCut;
    if (inA) clipped.push(a);
    if (inA && !inB) {
      const ex = cutPt(a, b);
      clipped.push(ex);
      prevExit = ex;
    } else if (!inA && inB) {
      const en = cutPt(a, b);
      if (prevExit) {
        pushBoundaryArc(prevExit, en);
        prevExit = null;
      } else {
        firstEntry = en;
      }
      clipped.push(en);
    }
  }
  if (prevExit && firstEntry) pushBoundaryArc(prevExit, firstEntry);
  if (clipped.length < 3) return false;
  for (let i = 0; i < clipped.length; i++) {
    projectSphereCompat(G, clipped[i], _projTmp);
    const px = _projTmp[0], py = _projTmp[1];
    if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
  }
  path.closePath();
  if (stats) stats.plain++;
  return true;
}

let lamX = new Float64Array(256), lamY = new Float64Array(256), lamK = new Float64Array(256);
function ensureLambertScratch(n) {
  if (lamX.length < n) {
    const cap = Math.max(n + 64, lamX.length * 2);
    lamX = new Float64Array(cap); lamY = new Float64Array(cap); lamK = new Float64Array(cap);
  }
}

/**
 * Project a spherical run and, for Lambert equal-area (`chartId === 4`), split whenever adjacent
 * projected points jump by more than `0.65 * G.Rpx` across the south-pole cut.
 */
function forEachProjectedRun(pts, closed, G, onSeg) {
  const n = pts.length;
  if (n < 2) return;
  if (G.chartId !== 4) {
    ensureScratch(n);
    for (let i = 0; i < n; i++) {
      projectSphereCompat(G, pts[i], _projTmp);
      scX[i] = _projTmp[0];
      scY[i] = _projTmp[1];
      scH[i] = _projTmp[2];
    }
    onSeg(scX, scY, scH, n, closed);
    return;
  }
  ensureLambertScratch(n);
  ensureScratch(n);
  for (let i = 0; i < n; i++) {
    projectSphereCompat(G, pts[i], _projTmp);
    lamX[i] = _projTmp[0];
    lamY[i] = _projTmp[1];
    lamK[i] = _projTmp[2];
  }
  const maxJump2 = (0.65 * G.Rpx) * (0.65 * G.Rpx);
  let jumps = 0, firstJump = -1;
  const edgeLim = closed ? n : n - 1;
  for (let i = 0; i < edgeLim; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const dx = lamX[j] - lamX[i], dy = lamY[j] - lamY[i];
    if (dx * dx + dy * dy > maxJump2) {
      if (firstJump < 0) firstJump = i;
      jumps++;
    }
  }
  if (jumps === 0) {
    for (let i = 0; i < n; i++) { scX[i] = lamX[i]; scY[i] = lamY[i]; scH[i] = lamK[i]; }
    onSeg(scX, scY, scH, n, closed);
    return;
  }
  const start = closed ? (firstJump + 1) % n : 0;
  let segN = 0;
  for (let k = 0; k < n; k++) {
    const idx = (start + k) % n;
    if (k > 0) {
      const prev = (start + k - 1) % n;
      const dx = lamX[idx] - lamX[prev], dy = lamY[idx] - lamY[prev];
      if (dx * dx + dy * dy > maxJump2) {
        if (segN >= 2) onSeg(scX, scY, scH, segN, false);
        segN = 0;
      }
    }
    scX[segN] = lamX[idx];
    scY[segN] = lamY[idx];
    scH[segN] = lamK[idx];
    segN++;
  }
  if (segN >= 2) onSeg(scX, scY, scH, segN, false);
}

function drawStereoRibbonRuns(runs, G, rib, minW, maxW, edgePath, bodyPath, hiPath, edgeRatio = 0.34, hiPad = 0, haloPath = null, rMax = 2.5, haloRatio = 0.65) {
  let drew = false;
  const k0 = G.originScale || (G.S * 0.5);
  for (const run of runs) {
    if (!run.pts || run.pts.length < 2) continue;
    forEachProjectedRun(run.pts, run.closed, G, (xs, ys, ks, n, segClosed) => {
      for (let i = 0; i < n; i++) {
        scH[i] = Math.max(minW, Math.min(maxW, rib * softConformalScale(ks[i], k0, rMax)));
      }
      if (haloPath) {
        const haTmp = new Float64Array(n);
        for (let i = 0; i < n; i++) haTmp[i] = scH[i] + Math.max(0.7, scH[i] * edgeRatio) + Math.max(1.1, scH[i] * haloRatio);
        traceRibbon(haloPath, xs, ys, haTmp, n, segClosed);
      }
      if (hiPath) {
        const hTmp = new Float64Array(n);
        for (let i = 0; i < n; i++) hTmp[i] = scH[i] + Math.max(2.2, hiPad + scH[i] * 0.45);
        traceRibbon(hiPath, xs, ys, hTmp, n, segClosed);
      }
      if (edgePath) {
        const eTmp = new Float64Array(n);
        for (let i = 0; i < n; i++) eTmp[i] = scH[i] + Math.max(haloPath ? 0.7 : 0.65, scH[i] * edgeRatio);
        traceRibbon(edgePath, xs, ys, eTmp, n, segClosed);
      }
      if (bodyPath) {
        traceRibbon(bodyPath, xs, ys, scH, n, segClosed);
      }
      drew = true;
    });
  }
  return drew;
}

function paintSphereRibbonTier(ctx, { col, edge, dark, fillP, mailEdgeP, mailBodyP, edgeP, plainP, hiP, hasMail, hasEdge, hasPlain, hasFill }) {
  if (hiP && (hasMail || hasPlain)) {
    ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
    ctx.fill(hiP);
  }
  if (hasFill) { ctx.fillStyle = col; ctx.fill(fillP); }
  if (hasMail) { ctx.fillStyle = mixHex(col, edge, 0.62); ctx.fill(mailEdgeP); ctx.fillStyle = col; ctx.fill(mailBodyP); }
  if (hasEdge) { ctx.fillStyle = mixHex(col, edge, 0.62); ctx.fill(edgeP); }
  if (hasPlain) { ctx.fillStyle = col; ctx.fill(plainP); }
}

function drawStereo(ctx, G, o, helpers) {
  const { ground, edge, ink, dark, isFluid, marksOff, roundOutline, commaStats, markStats } = helpers;
  const { W, H, cx, cy, Rpx } = G;
  const isDiscClip = G.chartId === 3 || G.chartId === 4;
  const zCut = G.chartId === 3 ? -0.02 : (G.chartId === 4 ? -0.992 : G.zCut);
  const scS = o.scene;
  const viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const nS = o.colors.length && o.names ? o.names.length : o.collar.length;
  const byFS = Array.from({ length: nS }, () => []);
  for (const c of (scS && scS.cones) || []) if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
  const selCS = (o.sel && o.sel.cones) || new Set();
  const RIB_S = o.ribbon || 0.075;

  if (isFluid && o.fluidOverlaySkip) return;
  ctx.save();
  ctx.beginPath();
  if (isDiscClip) {
    ctx.arc(cx, cy, Rpx, 0, TAU);
  } else {
    ctx.rect(0, 0, W, H);
  }
  if (!isFluid) {
    ctx.fillStyle = ground;
    ctx.fill();
  }
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Spherical weave (great-circle bands) — plain or Kagome interlaced
  if (!isFluid && o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
    const bands = o.sphereWeave.bands;
    const wMax = Math.max(10, Math.min(15, 0.036 * Math.min(W, H)));
    if (o.woven) {
      for (let bi = 0; bi < bands.length; bi++) {
        const b = bands[bi], runs = clipStereoRuns(b.pts, viewS, true, zCut);
        if (!runs.length) continue;
        const haloP = bi > 0 ? new Path2D() : null, edgeP = new Path2D(), bodyP = new Path2D();
        drawStereoRibbonRuns(runs, G, (b.half || 0.03) * 1.15, 1.0, wMax, edgeP, bodyP, null, 0.36, 0, haloP, 2.3);
        if (haloP) { ctx.fillStyle = ground; ctx.fill(haloP); }
        ctx.fillStyle = mixHex(b.color, edge, 0.62); ctx.fill(edgeP);
        ctx.fillStyle = b.color; ctx.fill(bodyP);
      }
      forEachSphereKagomePatch(bands, o.sphereWeave.crossings || [], viewS, {
        bothHemispheres: true,
        acceptQ: (q) => {
          if (q[2] < zCut + 0.02) return false;
          projectSphereCompat(G, q, _projTmp);
          const qx = _projTmp[0], qy = _projTmp[1];
          if (isDiscClip && (qx - cx) * (qx - cx) + (qy - cy) * (qy - cy) > (Rpx + 8) * (Rpx + 8)) return false;
          return qx >= -36 && qx <= W + 36 && qy >= -36 && qy <= H + 36;
        },
      }, (band, q, tVec, near, bUnder, sinCross) => {
        projectSphereCompat(G, q, _projTmp);
        const kq = _projTmp[2];
        const angHalf = near
          ? Math.min(0.32, Math.max(0.065, Math.max(...near.map((bi) => (bands[bi].half || 0.03) * 1.15)) * 3.1 + 4 / Math.max(20, kq)))
          : Math.min(0.34, Math.max(0.055, (((bUnder.half || 0.03) * 1.15) * 3.0 + 4 / Math.max(20, kq)) / sinCross));
        const half = (band.half || 0.03) * 1.15;
        const paintStrip = (scaleAng, layer, color) => {
          const runs = clipStereoRuns(sampleArcS2(q, tVec, angHalf * scaleAng, 10), null, false, zCut);
          if (!runs.length) return;
          const pth = new Path2D();
          drawStereoRibbonRuns(runs, G, half, 1.0, wMax, layer === 1 ? pth : null, layer === 2 ? pth : null, null, 0.36, 0, layer === 0 ? pth : null, 2.3);
          ctx.fillStyle = color;
          ctx.fill(pth);
        };
        paintStrip(1.0, 0, ground);
        paintStrip(1.04, 1, mixHex(band.color, edge, 0.62));
        paintStrip(1.08, 2, band.color);
      });
    } else {
      for (const b of bands) {
        const runs = clipStereoRuns(b.pts, viewS, true, zCut);
        if (!runs.length) continue;
        const edgeP = new Path2D(), bodyP = new Path2D();
        drawStereoRibbonRuns(runs, G, b.half || 0.03, 0.85, wMax, edgeP, bodyP, null, 0.34);
        ctx.fillStyle = mixHex(b.color, edge, 0.62); ctx.fill(edgeP);
        ctx.fillStyle = b.color; ctx.fill(bodyP);
      }
    }
  }

  // 2. Spherical commas
  if (!isFluid && o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
    const byCol = new Map();
    for (const p of o.sphereCommas.polys) {
      const col = edgeOf(o.colors[p.colorIdx % Math.max(1, o.colors.length)] || '#0072B2', p.edge, edge);
      let path = byCol.get(col);
      if (!path) byCol.set(col, (path = new Path2D()));
      traceStereoFill(path, p.pts, viewS, !!p.flip, 0, G, roundOutline, true, commaStats, zCut);
    }
    for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
  }

  // 3. Spherical collars / pebbles / rings / ripples
  if (!isFluid && o.collar && o.collar.length) {
    for (let f = nS - 1; f >= 0; f--) {
      const got = o.collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const at = scS && scS.rims && scS.rims.length ? byFS[f].concat(scS.rims.filter((r) => r.f === f)) : byFS[f];
      if (!at.length) continue;
      const col = o.colors[f] || '#0072B2';
      const mailEdgeP = new Path2D(), mailBodyP = new Path2D(), hiP = selCS.has(f) ? new Path2D() : null;
      const edgeP = new Path2D(), plainP = new Path2D(), fillP = new Path2D();
      let hasMail = false, hasEdge = false, hasPlain = false, hasFill = false;
      for (const poly of strands) {
        if (!poly || poly.length < 2) continue;
        const open = !!poly.open, look = poly.look || 'mail';
        const rib = poly.rib || RIB_S;
        const wMax = Math.max(poly.wmax || 11, 13);
        for (const c of at) {
          if (look === 'fill') {
            if (traceStereoFill(fillP, poly, c.T, !!c.flip, poly.half || 0, G, roundOutline, false, null, zCut)) hasFill = true;
          } else if (look === 'edge') {
            const runs = clipStereoRuns(poly, c.T, !open, zCut);
            if (drawStereoRibbonRuns(runs, G, Math.max(0.008, rib), EDGE_MIN * 0.5, Math.min(2.2, wMax * 0.5), null, edgeP, null)) hasEdge = true;
          } else if (look === 'plain') {
            const runs = clipStereoRuns(poly, c.T, !open, zCut);
            if (drawStereoRibbonRuns(runs, G, rib, 0.55, Math.min(6, wMax * 0.7), null, plainP, hiP, 0, 2.0)) hasPlain = true;
          } else {
            const runs = clipStereoRuns(poly, c.T, !open, zCut);
            if (drawStereoRibbonRuns(runs, G, rib, 0.65, wMax, mailEdgeP, mailBodyP, hiP, 0.34, 2.2)) hasMail = true;
          }
        }
      }
      paintSphereRibbonTier(ctx, { col, edge, dark, fillP, mailEdgeP, mailBodyP, edgeP, plainP, hiP, hasMail, hasEdge, hasPlain, hasFill });
    }
  }

  // 4. Spherical mirror arcs & antipodal glides
  const mInkS = o.mirrorInk || (isFluid ? (dark ? 'rgba(210,222,232,0.44)' : 'rgba(50,64,82,0.4)') : (dark ? 'rgba(210,222,232,0.82)' : 'rgba(70,84,104,0.78)'));
  const traceStereoStroke = (path, pts, closed) => {
    const runs = clipStereoRuns(pts, null, closed, zCut);
    for (const run of runs) {
      if (!run.pts || run.pts.length < 2) continue;
      forEachProjectedRun(run.pts, run.closed, G, (xs, ys, _ks, n, segClosed) => {
        for (let i = 0; i < n; i++) {
          if (i === 0) path.moveTo(xs[i], ys[i]); else path.lineTo(xs[i], ys[i]);
        }
        if (segClosed) path.closePath();
      });
    }
  };
  if (!marksOff && scS) {
    const mirrorList = (scS.mirrors && scS.mirrors.length) ? scS.mirrors : null;
    if (mirrorList) {
      const mp = pathOn(ctx);
      for (const mObj of mirrorList) if (mObj && mObj.pts && mObj.pts.length >= 2) traceStereoStroke(mp, mObj.pts, true);
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
    } else if (scS.segs && scS.segs.length) {
      const mp = pathOn(ctx);
      for (const seg of scS.segs) if (Array.isArray(seg) && seg.length >= 2) traceStereoStroke(mp, seg, false);
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
    }
  }
  if (!marksOff && scS && scS.glides && scS.glides.length) {
    const gp = pathOn(ctx);
    for (const g of scS.glides) {
      const pts = g.pts || g;
      if (Array.isArray(pts) && pts.length >= 2) traceStereoStroke(gp, pts, true);
    }
    ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.3;
    ctx.strokeStyle = isFluid ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)') : (dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)');
    ctx.stroke(gp); ctx.restore();
  }

  // 5. Spherical cone & corner marks (full visible sphere!)
  const ordsS = o.orders || null, ringBadgesS = [];
  ctx.beginPath();
  let hasDotsS = false;
  for (const c of (!marksOff && scS && scS.cones) || []) {
    if (!c.p || c.p[2] < zCut) continue;
    projectSphereCompat(G, c.p, _projTmp);
    const px = _projTmp[0], py = _projTmp[1], k = _projTmp[2];
    if (px < -24 || px > W + 24 || py < -24 || py > H + 24) continue;
    const ord = ordsS ? ordsS[c.f] : (c.order || 0);
    const r = Math.max(1.8, Math.min(10.5, markRadius(k * 0.72, MARK_UNIT)));
    const axes = sphereMarkAxes(G, c.T, c.p), ang = Math.atan2(axes[1], axes[0]);
    if (isRingOrder(ord) && r >= MARK_BADGE_R) {
      ringBadgesS.push({ n: ord, x: px, y: py, r, f: c.f, axes });
      recordMarkStat(markStats, ord, px, py, r, ang, c.corner);
      continue;
    }
    if (marked(ord) && r >= 1.6) {
      recordMarkStat(markStats, ord, px, py, r, ang, c.corner);
    } else markStats.dots++;
    appendSphereMark(ctx, ord, px, py, r, axes);
    hasDotsS = true;
  }
  paintSphereMarksFlush(ctx, { hasDots: hasDotsS, ringBadges: ringBadgesS, ink, ground, alpha: isFluid ? 0.78 : MARK_FADE, colors: isFluid ? o.colors : null });

  // 6. Feature name pills when decomposing (copy nearest viewport center)
  if (o.names && o.names.some(Boolean)) {
    const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let f = 0; f < nS; f++) {
      const text = o.names[f];
      if (!text) continue;
      let best = null, bestD2 = Infinity;
      for (const c of byFS[f]) {
        if (!c.p || c.p[2] < zCut) continue;
        projectSphereCompat(G, c.p, _projTmp);
        const px = _projTmp[0], py = _projTmp[1];
        if (isDiscClip && (px - cx) * (px - cx) + (py - cy) * (py - cy) > (Rpx + 1) * (Rpx + 1)) continue;
        if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
        const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (d2 < bestD2) { bestD2 = d2; best = { px, py }; }
      }
      if (best) drawNamePill(ctx, text, best.px, best.py - 14, plateS, selCS.has(f) ? ink : (o.colors[f] || ink));
    }
  }
  ctx.restore();
  if (isDiscClip) {
    if (!isFluid) drawSphereDiscRim(ctx, cx, cy, Rpx, dark, G.chartId === 3);
    else if (G.chartId === 3) drawSphereDiscRim(ctx, cx, cy, Rpx, dark, true);
  }
}

// ===============================================================================================================
// 2. PEIRCE QUINCUNCIAL RENDERER (WITH VIEW-KEYED LIFTED VECTOR CACHE FOR 0 ms INFINITE PANNING!)
// ===============================================================================================================

function bboxOf(pts) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const u = pts[i][0], v = pts[i][1];
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return [u0, u1, v0, v1];
}

function tileBBoxVisible(bb, tile, G, padPx = 44) {
  const { cx, cy, S, W, H, ox, oy } = G;
  const mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE;
  let uMin, uMax, vMin, vMax;
  if (tile.even) {
    uMin = mu + bb[0]; uMax = mu + bb[1];
    vMin = nv + bb[2]; vMax = nv + bb[3];
  } else {
    uMin = mu - bb[1]; uMax = mu - bb[0];
    vMin = nv - bb[3]; vMax = nv - bb[2];
  }
  const xMin = cx + S * (uMin + ox), xMax = cx + S * (uMax + ox);
  const yMin = cy - S * (vMax + oy), yMax = cy - S * (vMin + oy);
  return xMax >= -padPx && xMin <= W + padPx && yMax >= -padPx && yMin <= H + padPx;
}

function precomputeLifted(pts, M, closed, wantFill, flip = false, half = 0) {
  if (!pts || pts.length < 2) return null;
  let w = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) w[i] = M ? xform3(M, pts[i]) : pts[i];
  if (wantFill && ((half > 0) !== !!flip)) w = w.slice().reverse();
  const lifted = peirceLiftCurve(w, closed, wantFill);
  if (!lifted || lifted.pts.length < 2) return null;
  const L = lifted.pts.length;
  const us = new Float64Array(L), vs = new Float64Array(L), ks = new Float64Array(L);
  for (let i = 0; i < L; i++) {
    us[i] = lifted.pts[i][0];
    vs[i] = lifted.pts[i][1];
    ks[i] = peirceConformalScale(lifted.s2[i]);
  }
  return { us, vs, ks, n: L, kind: lifted.kind, evenOnly: lifted.evenOnly, bbox: bboxOf(lifted.pts) };
}

function buildPeirceCache(o, viewS, isFluid, marksOff) {
  const scS = o.scene;
  const nS = o.colors.length && o.names ? o.names.length : o.collar.length;
  const byFS = Array.from({ length: nS }, () => []);
  for (const c of (scS && scS.cones) || []) if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);

  // 1. Weave & Kagome
  const weaveBands = [];
  const kagomePatches = [];
  if (!isFluid && o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
    const bands = o.sphereWeave.bands;
    for (let bi = 0; bi < bands.length; bi++) {
      const b = bands[bi];
      const lifted = precomputeLifted(b.pts, viewS, true, false);
      if (lifted) weaveBands.push({ band: b, bi, lifted });
    }
    if (o.woven) {
      forEachSphereKagomePatch(bands, o.sphereWeave.crossings || [], viewS, { bothHemispheres: true }, (band, q, tVec, near, bUnder, sinCross) => {
        const angHalf = near
          ? Math.min(0.32, Math.max(0.065, Math.max(...near.map((bi) => (bands[bi].half || 0.03) * 1.15)) * 3.1 + 0.03))
          : Math.min(0.34, Math.max(0.055, (((bUnder.half || 0.03) * 1.15) * 3.0 + 0.03) / sinCross));
        const lH = precomputeLifted(sampleArcS2(q, tVec, angHalf, 10), null, false, false);
        const lE = precomputeLifted(sampleArcS2(q, tVec, angHalf * 1.05, 10), null, false, false);
        const lB = precomputeLifted(sampleArcS2(q, tVec, angHalf * 1.10, 10), null, false, false);
        if (lH && lE && lB) kagomePatches.push({ band, lH, lE, lB });
      });
    }
  }

  // 2. Commas
  const commas = [];
  if (!isFluid && o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
    for (const p of o.sphereCommas.polys) {
      const lifted = precomputeLifted(p.pts, viewS, true, true, !!p.flip, 0);
      if (lifted) commas.push({ colorIdx: p.colorIdx, lifted, edge: !!p.edge });
    }
  }

  // 3. Collars / Pebbles / Rings / Ripples (per feature f)
  const collarTiers = [];
  if (!isFluid && o.collar && o.collar.length) {
    for (let f = nS - 1; f >= 0; f--) {
      const got = o.collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const at = scS && scS.rims && scS.rims.length ? byFS[f].concat(scS.rims.filter((r) => r.f === f)) : byFS[f];
      if (!at.length) continue;
      const items = [];
      for (const poly of strands) {
        if (!poly || poly.length < 2) continue;
        const open = !!poly.open, look = poly.look || 'mail';
        const rib = poly.rib || (o.ribbon || 0.075), wmax = poly.wmax || 11;
        const half = poly.half || 0;
        const wantFill = look === 'fill';
        // Equatorial bands in sphere.js have open=true but wrap k=0..N back to start; treat as closed loop for continuous lifting!
        const isClosed = wantFill || !open || (poly.length > 2 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1], poly[0][2] - poly[poly.length - 1][2]) < 1e-4);
        const srcPoly = isClosed && !wantFill && open ? poly.slice(0, poly.length - 1) : poly;
        for (const c of at) {
          const lifted = precomputeLifted(srcPoly, c.T, isClosed, wantFill, !!c.flip, half);
          if (lifted) items.push({ look, rib, wmax, lifted });
        }
      }
      if (items.length) collarTiers.push({ f, items });
    }
  }

  // 4. Mirrors & Glides
  const mirrors = [], glides = [];
  if (!marksOff && scS) {
    if (scS.mirrors && scS.mirrors.length) {
      for (const mObj of scS.mirrors) {
        if (mObj && mObj.pts && mObj.pts.length >= 2) {
          const l = precomputeLifted(mObj.pts, null, true, false);
          if (l) mirrors.push(l);
        }
      }
    } else if (scS.segs && scS.segs.length) {
      for (const seg of scS.segs) {
        if (Array.isArray(seg) && seg.length >= 2) {
          const l = precomputeLifted(refineS2(seg, null, false, 0.992), null, false, false);
          if (l) mirrors.push(l);
        }
      }
    }
    if (scS.glides && scS.glides.length) {
      for (const g of scS.glides) {
        const pts = g.pts || g;
        if (Array.isArray(pts) && pts.length >= 2) {
          const l = precomputeLifted(pts, null, true, false);
          if (l) glides.push(l);
        }
      }
    }
  }

  // 5. Cones & Corner Marks
  const dummyG = { chartId: 2 };
  const cones = [];
  if (scS && scS.cones) {
    for (const c of scS.cones) {
      if (!c.p) continue;
      const Z = s2ToPeirce(c.p, [0, 0]);
      const kScale = peirceConformalScale(c.p);
      const onBranch = (c.p[1] * c.p[1] + c.p[2] * c.p[2]) * (c.p[0] * c.p[0] + c.p[2] * c.p[2]) < 1e-4;
      const ang = !marksOff ? markAngleSphere(dummyG, c.T, c.p) : 0;
      cones.push({ f: c.f, order: c.order || 0, corner: !!c.corner, u: Z[0], v: Z[1], kScale, ang, onBranch });
    }
  }

  return { weaveBands, kagomePatches, commas, collarTiers, mirrors, glides, cones };
}

function peirceViewKey(o, viewS, isFluid, marksOff) {
  let vk = `${o.scene && o.scene.key}|${isFluid ? 1 : 0}|${marksOff ? 1 : 0}|${o.woven ? 1 : 0}|${o.sphereCommas ? o.sphereCommas.count : 0}|${o.sphereWeave ? o.sphereWeave.count : 0}`;
  for (let i = 0; i < 9; i++) vk += '|' + Math.round(viewS[i] * 1e7);
  return vk;
}

function fillPeirceTileCoords(us, vs, n, tile, G) {
  const { cx, cy, S, ox, oy } = G;
  const mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE;
  const s = tile.even ? 1 : -1;
  for (let i = 0; i < n; i++) {
    scX[i] = cx + S * (mu + s * us[i] + ox);
    scY[i] = cy - S * (nv + s * vs[i] + oy);
  }
}

function stampPeirceRibbon(lifted, tiles, G, rib, minW, maxW, edgePath, bodyPath, hiPath, edgeRatio = 0.34, hiPad = 0, haloPath = null) {
  const { S } = G;
  const { us, vs, ks, n, kind, evenOnly, bbox } = lifted;
  const isClosed = kind === 'closed', cyclic = kind === 'wave';
  let drew = false;
  ensureScratch(n);
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti];
    if ((evenOnly && !tile.even) || !tileBBoxVisible(bbox, tile, G, maxW + 24)) continue;
    fillPeirceTileCoords(us, vs, n, tile, G);
    for (let i = 0; i < n; i++) scH[i] = Math.max(minW, Math.min(maxW, rib * S * softConformalScale(ks[i], K0_PEIRCE, 2.05)));
    if (haloPath) {
      const haTmp = new Float64Array(n);
      for (let i = 0; i < n; i++) haTmp[i] = scH[i] + Math.max(0.7, scH[i] * edgeRatio) + Math.max(1.1, scH[i] * 0.65);
      traceRibbon(haloPath, scX, scY, haTmp, n, isClosed, cyclic);
    }
    if (hiPath) {
      const hTmp = new Float64Array(n);
      for (let i = 0; i < n; i++) hTmp[i] = scH[i] + Math.max(2.2, hiPad + scH[i] * 0.45);
      traceRibbon(hiPath, scX, scY, hTmp, n, isClosed, cyclic);
    }
    if (edgePath) {
      const eTmp = new Float64Array(n);
      for (let i = 0; i < n; i++) eTmp[i] = scH[i] + Math.max(0.65, scH[i] * edgeRatio);
      traceRibbon(edgePath, scX, scY, eTmp, n, isClosed, cyclic);
    }
    if (bodyPath) traceRibbon(bodyPath, scX, scY, scH, n, isClosed, cyclic);
    drew = true;
  }
  return drew;
}

function stampPeirceFill(path, lifted, tiles, G, roundOutline, wantRound = false, stats = null) {
  const { us, vs, n, kind, evenOnly, bbox } = lifted;
  if (n < 3) return false;
  let drew = false;
  ensureScratch(n);
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti];
    if ((evenOnly && !tile.even) || !tileBBoxVisible(bbox, tile, G, 20)) continue;
    fillPeirceTileCoords(us, vs, n, tile, G);
    if (wantRound && kind === 'closed' && roundOutline) {
      roundOutline(path, scX, scY, n);
      if (stats) stats.round++;
    } else {
      path.moveTo(scX[0], scY[0]);
      for (let i = 1; i < n; i++) path.lineTo(scX[i], scY[i]);
      path.closePath();
      if (stats) stats.plain++;
    }
    drew = true;
  }
  return drew;
}

function stampPeirceStroke(path, lifted, tiles, G) {
  const { cx, cy, S, ox, oy } = G;
  const { us, vs, n, kind, evenOnly, bbox } = lifted;
  if (n < 2) return;
  const isClosed = kind === 'closed';
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti];
    if (evenOnly && !tile.even) continue;
    if (!tileBBoxVisible(bbox, tile, G, 16)) continue;
    const mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE;
    if (tile.even) {
      path.moveTo(cx + S * (mu + us[0] + ox), cy - S * (nv + vs[0] + oy));
      for (let i = 1; i < n; i++) path.lineTo(cx + S * (mu + us[i] + ox), cy - S * (nv + vs[i] + oy));
    } else {
      path.moveTo(cx + S * (mu - us[0] + ox), cy - S * (nv - vs[0] + oy));
      for (let i = 1; i < n; i++) path.lineTo(cx + S * (mu - us[i] + ox), cy - S * (nv - vs[i] + oy));
    }
    if (isClosed) path.closePath();
  }
}

function drawPeirce(ctx, G, o, helpers, cache) {
  const { ground, edge, ink, dark, isFluid, marksOff, roundOutline, commaStats, markStats } = helpers;
  const { W, H, cx, cy, S, ox, oy } = G;
  const scS = o.scene;
  const viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const nS = o.colors.length && o.names ? o.names.length : o.collar.length;
  const selCS = (o.sel && o.sel.cones) || new Set();

  if (isFluid && o.fluidOverlaySkip) return;

  // Reuse cached Peirce lifts across infinite 2D panning (only rebuild when sphere view, print, or collar changes)
  const vk = peirceViewKey(o, viewS, isFluid, marksOff);
  if (cache.key !== vk || cache.collar !== o.collar || cache.commas !== o.sphereCommas || cache.weave !== o.sphereWeave) {
    cache.data = buildPeirceCache(o, viewS, isFluid, marksOff);
    cache.key = vk;
    cache.collar = o.collar;
    cache.commas = o.sphereCommas;
    cache.weave = o.sphereWeave;
  }
  const C = cache.data;
  const tiles = peirceVisibleTiles(G, 3.2 * PEIRCE_K);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  if (!isFluid) {
    ctx.fillStyle = ground;
    ctx.fill();
  }
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Spherical weave & Kagome
  if (!isFluid && C.weaveBands.length) {
    const wMax = Math.max(10, Math.min(14, 0.035 * Math.min(W, H)));
    if (o.woven) {
      for (const { band, bi, lifted } of C.weaveBands) {
        const half = (band.half || 0.03) * 1.15;
        const haloP = bi > 0 ? new Path2D() : null;
        const edgeP = new Path2D(), bodyP = new Path2D();
        stampPeirceRibbon(lifted, tiles, G, half, 1.0, wMax, edgeP, bodyP, null, 0.36, 0, haloP);
        if (haloP) { ctx.fillStyle = ground; ctx.fill(haloP); }
        ctx.fillStyle = mixHex(band.color, edge, 0.62); ctx.fill(edgeP);
        ctx.fillStyle = band.color; ctx.fill(bodyP);
      }
      for (const { band, lH, lE, lB } of C.kagomePatches) {
        const half = (band.half || 0.03) * 1.15;
        const haloP = new Path2D(), edgeP = new Path2D(), bodyP = new Path2D();
        stampPeirceRibbon(lH, tiles, G, half, 1.0, wMax, null, null, null, 0.36, 0, haloP);
        stampPeirceRibbon(lE, tiles, G, half, 1.0, wMax, edgeP, null, null, 0.36, 0);
        stampPeirceRibbon(lB, tiles, G, half, 1.0, wMax, null, bodyP, null, 0.36, 0);
        ctx.fillStyle = ground; ctx.fill(haloP);
        ctx.fillStyle = mixHex(band.color, edge, 0.62); ctx.fill(edgeP);
        ctx.fillStyle = band.color; ctx.fill(bodyP);
      }
    } else {
      for (const { band, lifted } of C.weaveBands) {
        const edgeP = new Path2D(), bodyP = new Path2D();
        stampPeirceRibbon(lifted, tiles, G, band.half || 0.03, 0.85, wMax, edgeP, bodyP, null, 0.34);
        ctx.fillStyle = mixHex(band.color, edge, 0.62); ctx.fill(edgeP);
        ctx.fillStyle = band.color; ctx.fill(bodyP);
      }
    }
  }

  // 2. Commas
  if (!isFluid && C.commas.length) {
    const byCol = new Map();
    for (const item of C.commas) {
      const col = edgeOf(o.colors[item.colorIdx % Math.max(1, o.colors.length)] || '#0072B2', item.edge, edge);
      let path = byCol.get(col);
      if (!path) byCol.set(col, (path = new Path2D()));
      stampPeirceFill(path, item.lifted, tiles, G, roundOutline, true, commaStats);
    }
    for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
  }

  // 3. Collars / Pebbles / Rings / Ripples
  if (!isFluid && C.collarTiers.length) {
    for (const tier of C.collarTiers) {
      const f = tier.f;
      const col = o.colors[f] || '#0072B2';
      const mailEdgeP = new Path2D(), mailBodyP = new Path2D(), hiP = selCS.has(f) ? new Path2D() : null;
      const edgeP = new Path2D(), plainP = new Path2D(), fillP = new Path2D();
      let hasMail = false, hasEdge = false, hasPlain = false, hasFill = false;
      for (const it of tier.items) {
        const wMax = it.wmax || 11;
        if (it.look === 'fill') {
          if (stampPeirceFill(fillP, it.lifted, tiles, G, roundOutline, false)) hasFill = true;
        } else if (it.look === 'edge') {
          if (stampPeirceRibbon(it.lifted, tiles, G, Math.max(0.008, it.rib), EDGE_MIN * 0.5, Math.min(2.2, wMax * 0.5), null, edgeP, null)) hasEdge = true;
        } else if (it.look === 'plain') {
          if (stampPeirceRibbon(it.lifted, tiles, G, it.rib, 0.55, Math.min(6, wMax * 0.7), null, plainP, hiP, 0, 2.0)) hasPlain = true;
        } else {
          if (stampPeirceRibbon(it.lifted, tiles, G, it.rib, 0.65, wMax, mailEdgeP, mailBodyP, hiP, 0.34, 2.2)) hasMail = true;
        }
      }
      paintSphereRibbonTier(ctx, { col, edge, dark, fillP, mailEdgeP, mailBodyP, edgeP, plainP, hiP, hasMail, hasEdge, hasPlain, hasFill });
    }
  }

  const paintPeirceCones = (targetCtx, coneTiles, tG, pad, doDraw, doStats, colors, alpha) => {
    const badges = [];
    if (doDraw) targetCtx.beginPath();
    let hasDots = false;
    for (let ti = 0; ti < coneTiles.length; ti++) {
      const tile = coneTiles[ti], mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE, s = tile.even ? 1 : -1;
      for (let ci = 0; ci < C.cones.length; ci++) {
        const c = C.cones[ci];
        if (c.onBranch && !tile.even) continue;
        const px = tG.cx + S * (mu + s * c.u + tG.ox), py = tG.cy - S * (nv + s * c.v + tG.oy);
        if (px < -pad || px > tG.W + pad || py < -pad || py > tG.H + pad) continue;
        const ord = ordsS ? ordsS[c.f] : c.order;
        const r = Math.max(1.8, Math.min(9.5, markRadius(S * c.kScale * 0.72, MARK_UNIT)));
        const ang = tile.even ? c.ang : c.ang + Math.PI;
        if (isRingOrder(ord) && r >= MARK_BADGE_R) {
          if (doDraw) badges.push({ n: ord, x: px, y: py, r, f: c.f, axes: rotatedAxes(ang) });
          if (doStats) recordMarkStat(markStats, ord, px, py, r, ang, c.corner);
          continue;
        }
        if (marked(ord) && r >= 1.6) {
          if (doStats) recordMarkStat(markStats, ord, px, py, r, ang, c.corner);
          if (doDraw) markShape(targetCtx, ord, px, py, r, ang);
        } else {
          if (doStats) markStats.dots++;
          if (doDraw) { targetCtx.moveTo(px + r, py); targetCtx.arc(px, py, r, 0, TAU); }
        }
        hasDots = true;
      }
    }
    if (doDraw) paintSphereMarksFlush(targetCtx, { hasDots, ringBadges: badges, ink, ground, alpha, colors });
  };

  // 4 & 5. Mirrors, Glides, and Cone/Corner Marks
  const ordsS = o.orders || null;
  const markTiles = peirceVisibleTiles(G, 1.2 * PEIRCE_K);
  const periodPx = PEIRCE_PERIOD * S;
  // (told to a pen, the marks are strokes in every tile: a picture of them laid again and again is nothing it can say)
  const canCacheFluidOverlay = isFluid && !marksOff && !ctx.newPath && typeof document !== 'undefined' && periodPx >= 32 && periodPx <= 2400;
  let usedOverlayTile = false;
  if (canCacheFluidOverlay) {
    const rawDpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const tileDpr = Math.min(rawDpr, 1536 / periodPx);
    const tW = Math.max(16, Math.round(periodPx * tileDpr));
    const colKey = Array.isArray(o.colors) ? o.colors.join(',') : '';
    const ordKey = Array.isArray(ordsS) ? ordsS.join(',') : '';
    const oKey = `${vk}|${Math.round(S * 4)}|${tW}|${dark ? 1 : 0}|${ink}|${ground}|${o.mirrorInk || ''}|${colKey}|${ordKey}`;
    if (!cache.overlayCanvas) cache.overlayCanvas = document.createElement('canvas');
    if (cache.overlayKey !== oKey || cache.overlayCanvas.width !== tW || cache.overlayCanvas.height !== tW) {
      const oc = cache.overlayCanvas;
      if (oc.width !== tW || oc.height !== tW) { oc.width = tW; oc.height = tW; }
      const octx = oc.getContext('2d');
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, tW, tW);
      const sc = tW / periodPx;
      octx.setTransform(sc, 0, 0, sc, 0, 0);
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      const tileG = { W: periodPx, H: periodPx, cx: 0, cy: periodPx, S, ox: 0, oy: 0 };
      const pTiles = [];
      for (let m = -1; m <= 3; m++) for (let n = -1; n <= 3; n++) pTiles.push({ m, n, even: ((m + n) & 1) === 0 });
      const mInkS = o.mirrorInk || (dark ? 'rgba(210,222,232,0.44)' : 'rgba(50,64,82,0.4)');
      if (C.mirrors.length) {
        const mp = new Path2D();
        for (const l of C.mirrors) stampPeirceStroke(mp, l, pTiles, tileG);
        octx.save(); octx.setLineDash([6, 4]); octx.lineWidth = 1.15; octx.strokeStyle = mInkS; octx.stroke(mp); octx.restore();
      }
      if (C.glides.length) {
        const gp = new Path2D();
        for (const l of C.glides) stampPeirceStroke(gp, l, pTiles, tileG);
        octx.save(); octx.setLineDash([6, 4]); octx.lineWidth = 1.1;
        octx.strokeStyle = dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)';
        octx.stroke(gp); octx.restore();
      }
      paintPeirceCones(octx, pTiles, tileG, 16, true, false, o.colors, 0.78);
      cache.overlayKey = oKey;
    }
    const baseLeft = cx + S * ox, baseBot = cy - S * oy;
    const pMin = Math.floor(-baseLeft / periodPx), pMax = Math.floor((W - baseLeft) / periodPx);
    const qMin = Math.floor((baseBot - H) / periodPx), qMax = Math.floor(baseBot / periodPx);
    for (let p = pMin; p <= pMax; p++) {
      const dx = baseLeft + p * periodPx;
      for (let q = qMin; q <= qMax; q++) ctx.drawImage(cache.overlayCanvas, dx, baseBot - (q + 1) * periodPx, periodPx, periodPx);
    }
    usedOverlayTile = true;
    if (!o.motion && C.cones.length) paintPeirceCones(null, markTiles, G, 20, false, true, null, 1);
  }

  if (!usedOverlayTile) {
    const mInkS = o.mirrorInk || (isFluid ? (dark ? 'rgba(210,222,232,0.44)' : 'rgba(50,64,82,0.4)') : (dark ? 'rgba(210,222,232,0.82)' : 'rgba(70,84,104,0.78)'));
    if (!marksOff && C.mirrors.length) {
      const mp = pathOn(ctx);
      for (const l of C.mirrors) stampPeirceStroke(mp, l, tiles, G);
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
    }
    if (!marksOff && C.glides.length) {
      const gp = pathOn(ctx);
      for (const l of C.glides) stampPeirceStroke(gp, l, tiles, G);
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.3;
      ctx.strokeStyle = isFluid ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)') : (dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)');
      ctx.stroke(gp); ctx.restore();
    }
    if (!marksOff && C.cones.length) paintPeirceCones(ctx, markTiles, G, 20, true, true, isFluid ? o.colors : null, isFluid ? 0.78 : MARK_FADE);
  }

  // 6. Feature name pills (copy nearest viewport center across all visible tiles)
  if (o.names && o.names.some(Boolean)) {
    const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const bestPerF = new Array(nS).fill(null);
    const bestD2 = new Float64Array(nS).fill(Infinity);
    for (let ti = 0; ti < markTiles.length; ti++) {
      const tile = markTiles[ti], mu = tile.m * PEIRCE_TILE, nv = tile.n * PEIRCE_TILE, s = tile.even ? 1 : -1;
      for (let ci = 0; ci < C.cones.length; ci++) {
        const c = C.cones[ci];
        if (c.f < 0 || c.f >= nS || !o.names[c.f]) continue;
        const px = cx + S * (mu + s * c.u + ox), py = cy - S * (nv + s * c.v + oy);
        if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
        const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (d2 < bestD2[c.f]) { bestD2[c.f] = d2; bestPerF[c.f] = { px, py }; }
      }
    }
    for (let f = 0; f < nS; f++) {
      const best = bestPerF[f];
      if (best) drawNamePill(ctx, o.names[f], best.px, best.py - 14, plateS, selCS.has(f) ? ink : (o.colors[f] || ink));
    }
  }
  ctx.restore();
}

/**
 * Create a stateful projected-sphere drawer (keeps a lightweight lifted-geometry cache for Peirce Quincuncial).
 */
export function createSphereDrawer() {
  const peirceCache = { key: '', collar: null, commas: null, weave: null, data: null };
  return function drawSphereProjected(ctx, G, o, helpers) {
    if (G.chartId === 1 || G.chartId === 3 || G.chartId === 4) return drawStereo(ctx, G, o, helpers);
    if (G.chartId === 2) return drawPeirce(ctx, G, o, helpers, peirceCache);
  };
}
