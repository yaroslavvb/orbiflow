// sphere-dashes.js — Body-fixed spherical dash specifications and geometry helpers for mirrors and antipodal glides.
// Pure math module (no DOM, no circular imports).

import { peirceLiftNext, onSheet } from './sphere-chart.js';
import { dot3, cross3, norm3, apply3 } from './gl-math.js';
import { hypDashBucket, MARK_MAX } from './marks.js';

const TAU = 2 * Math.PI;
const SPEC_CACHE = new Map();

/**
 * Bucket base sphere radius (at zoom = 1) so dash placement stays identical across rest, zoom, and cubemap bakes.
 */
export const sphereDashBucket = hypDashBucket;

/**
 * Deterministic S^2 angular dash specification keyed by base radius bucket and line kind ('mirror' | 'glide'), `most` the picture's largest mark (marks.js, markMost).
 * Always emits a multiple of 4 dashes around the great circle so antipodal pairs and poles match identically.
 */
export function sphereDashSpec(rpxBase, kind = 'mirror', most = MARK_MAX) {
  const rBucket = sphereDashBucket(rpxBase);
  const isGlide = kind === 'glide';
  const cacheKey = `${rBucket}|${isGlide ? 'g' : 'm'}|${most}`;
  const cached = SPEC_CACHE.get(cacheKey);
  if (cached) return cached;

  const periodPx = (isGlide ? 1.68 : 2.4) * most;
  const duty = isGlide ? 3 / 7 : 0.6;
  const quads = Math.max(4, Math.round((Math.PI * 0.5) / (periodPx / rBucket)));
  const count = quads * 4;
  const period = TAU / count;
  const dash = period * duty;
  const gap = period - dash;
  const trig = new Float64Array(count * 4);
  for (let k = 0; k < count; k++) {
    const c = k * period;
    const a0 = c - 0.5 * dash;
    const a1 = c + 0.5 * dash;
    const off = k * 4;
    trig[off] = Math.cos(a0);
    trig[off + 1] = Math.sin(a0);
    trig[off + 2] = Math.cos(a1);
    trig[off + 3] = Math.sin(a1);
  }
  const spec = { rBucket, kind: isGlide ? 'glide' : 'mirror', quads, count, period, dash, gap, trig };
  SPEC_CACHE.set(cacheKey, spec);
  return spec;
}

/** A point of the sphere or an axis as a unit vector, turned by viewM where there is one. */
const unitIn = (viewM, q) => norm3(viewM ? apply3(viewM, q) : q);

/**
 * Extract orthonormal great-circle basis { e1, e2 } in the active coordinate frame (applying optional viewM).
 */
function circleFrame(circle, viewM = null) {
  if (!circle) return null;
  if (circle.e1 && circle.e2) {
    return {
      e1: viewM ? norm3(apply3(viewM, circle.e1)) : circle.e1,
      e2: viewM ? norm3(apply3(viewM, circle.e2)) : circle.e2,
    };
  }
  const pts = Array.isArray(circle) ? circle : circle.pts;
  if (!pts || pts.length < 2) return null;
  const e1 = unitIn(viewM, pts[0]);
  let n = circle.n ? unitIn(viewM, circle.n) : null;
  if (!n) {
    for (let i = 1; i < pts.length; i++) {
      const cr = cross3(e1, unitIn(viewM, pts[i]));
      if (Math.hypot(cr[0], cr[1], cr[2]) > 1e-6) { n = norm3(cr); break; }
    }
    if (!n) return null;
  }
  const e2 = norm3(cross3(n, e1));
  return { e1, e2 };
}

/**
 * Build unit S^2 endpoint pairs `[p0, p1]` for every dash around a great circle.
 */
export function buildCircleDashArcs(circle, spec, viewM = null) {
  const frame = circleFrame(circle, viewM);
  if (!frame || !spec) return [];
  const { e1, e2 } = frame;
  const { count, trig } = spec;
  const out = new Array(count);
  for (let k = 0; k < count; k++) {
    const off = k * 4;
    const c0 = trig[off], s0 = trig[off + 1];
    const c1 = trig[off + 2], s1 = trig[off + 3];
    out[k] = [
      norm3([c0 * e1[0] + s0 * e2[0], c0 * e1[1] + s0 * e2[1], c0 * e1[2] + s0 * e2[2]]),
      norm3([c1 * e1[0] + s1 * e2[0], c1 * e1[1] + s1 * e2[1], c1 * e1[2] + s1 * e2[2]]),
    ];
  }
  return out;
}

function isFullCircleEntry(item) {
  if (!item) return false;
  if (item.e1 && item.e2) return true;
  if (Array.isArray(item.pts) && item.pts.length > 2) return true;
  return Array.isArray(item) && item.length > 2;
}

/**
 * The dashes along an open run of the sphere, by arc length: the ends of their pieces, two by two (a corner of the run
 * cuts a dash into two).
 */
function runDashEnds(pts, viewM, { period, dash }) {
  const ends = [];
  let dist = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = unitIn(viewM, pts[i]), b = unitIn(viewM, pts[i + 1]);
    const segLen = 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    if (!(segLen > 1e-6)) continue;
    let pos = 0;
    while (pos < segLen - 1e-6) {
      const phase = ((dist + pos) % period + period) % period;
      if (phase < dash - 1e-7) {
        const take = Math.max(1e-5, Math.min(segLen - pos, dash - phase));
        const t0 = pos / segLen, t1 = Math.min(1, (pos + take) / segLen);
        ends.push(
          norm3([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), a[2] + t0 * (b[2] - a[2])]),
          norm3([a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), a[2] + t1 * (b[2] - a[2])]),
        );
        pos += take;
      } else {
        pos += Math.max(1e-5, Math.min(segLen - pos, period - phase));
      }
    }
    dist += segLen;
  }
  return ends;
}

function traceGlobeDashSeg(path, ax, ay, az, bx, by, bz, cx, cy, Rpx, splitDepth) {
  if (az < 0 && bz < 0) return false;
  if (az < 0 || bz < 0) {
    const t = az / (az - bz);
    const ix = ax + t * (bx - ax), iy = ay + t * (by - ay);
    const l = Math.hypot(ix, iy) || 1;
    if (az < 0) { ax = ix / l; ay = iy / l; az = 0; }
    else { bx = ix / l; by = iy / l; bz = 0; }
  }
  if (splitDepth > 0) {
    const mx = ax + bx, my = ay + by, mz = az + bz;
    const ml = Math.hypot(mx, my, mz);
    if (ml > 1e-6) {
      const inv = 1 / ml;
      const pmx = mx * inv, pmy = my * inv, pmz = mz * inv;
      const d1 = traceGlobeDashSeg(path, ax, ay, az, pmx, pmy, pmz, cx, cy, Rpx, splitDepth - 1);
      const d2 = traceGlobeDashSeg(path, pmx, pmy, pmz, bx, by, bz, cx, cy, Rpx, splitDepth - 1);
      return d1 || d2;
    }
  }
  path.moveTo(cx + Rpx * ax, cy - Rpx * ay);
  path.lineTo(cx + Rpx * bx, cy - Rpx * by);
  return true;
}

/** The dashes of the circles on the half of the ball that is turned to the eye, into the path. `split`: each is laid in 2^split straight pieces. Was any seen? */
function globeDashes(path, circles, viewM, cx, cy, Rpx, spec, split) {
  const { count, trig } = spec;
  let drew = false;
  for (let ci = 0; ci < circles.length; ci++) {
    const item = circles[ci];
    if (!item) continue;
    if (isFullCircleEntry(item)) {
      const frame = circleFrame(item, viewM);
      if (!frame) continue;
      const { e1, e2 } = frame;
      const e1x = e1[0], e1y = e1[1], e1z = e1[2];
      const e2x = e2[0], e2y = e2[1], e2z = e2[2];
      for (let k = 0; k < count; k++) {
        const off = k * 4;
        const c0 = trig[off], s0 = trig[off + 1];
        const c1 = trig[off + 2], s1 = trig[off + 3];
        const az = c0 * e1z + s0 * e2z;
        const bz = c1 * e1z + s1 * e2z;
        if (az < 0 && bz < 0) continue;
        const ax = c0 * e1x + s0 * e2x;
        const ay = c0 * e1y + s0 * e2y;
        const bx = c1 * e1x + s1 * e2x;
        const by = c1 * e1y + s1 * e2y;
        if (traceGlobeDashSeg(path, ax, ay, az, bx, by, bz, cx, cy, Rpx, split)) drew = true;
      }
    } else {
      const pts = Array.isArray(item) ? item : item.pts;
      if (!pts || pts.length < 2) continue;
      const ends = runDashEnds(pts, viewM, spec);
      for (let i = 0; i < ends.length; i += 2) {
        const p0 = ends[i], p1 = ends[i + 1];
        if (traceGlobeDashSeg(path, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], cx, cy, Rpx, split)) drew = true;
      }
    }
  }
  return drew;
}
const onGlobe = new WeakMap();
/**
 * Trace body-fixed spherical dashes on the orthographic 3D globe (clipped at z >= 0). In a picture that `moves` they are kept in the ball's own unit as they were traced for these `circles` as they stand, and laid by one call: a ball that only
 * grows, or that a hand takes along, has them once.
 */
export function traceSphereGlobeDashes(path, circles, viewM, cx, cy, Rpx, spec, moves = false) {
  if (!circles || !circles.length || !spec) return false;
  const { dash } = spec, split = Rpx * dash > 14 ? (Rpx * dash > 36 ? 2 : 1) : 0, view = viewM ? viewM.join() : '';
  if (!moves) return globeDashes(path, circles, viewM, cx, cy, Rpx, spec, split);
  let kept = onGlobe.get(circles);
  if (!kept || kept.spec !== spec || kept.split !== split || kept.view !== view) { const one = new Path2D(); onGlobe.set(circles, (kept = { spec, split, view, one, any: globeDashes(one, circles, viewM, 0, 0, 1, spec, split) })); }
  if (kept.any) path.addPath(kept.one, { a: Rpx, b: 0, c: 0, d: Rpx, e: cx, f: cy });
  return kept.any;
}

const _pA = [0, 0, 0];
const _pB = [0, 0, 0];
const _pM = [0, 0, 0];

function traceProjectedDashSeg(path, a, b, G, zCut, projectFn, maxDepth) {
  let ax = a[0], ay = a[1], az = a[2];
  let bx = b[0], by = b[1], bz = b[2];
  if (az < zCut && bz < zCut) return false;
  if (az < zCut || bz < zCut) {
    const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut));
    const t = (zCut - az) / (bz - az);
    const ix = ax + t * (bx - ax), iy = ay + t * (by - ay);
    const l = Math.hypot(ix, iy) || 1;
    const cx = (ix / l) * rXY, cy = (iy / l) * rXY;
    if (az < zCut) { ax = cx; ay = cy; az = zCut; }
    else { bx = cx; by = cy; bz = zCut; }
  }
  const p0 = [ax, ay, az];
  const p1 = [bx, by, bz];
  projectFn(G, p0, _pA);
  projectFn(G, p1, _pB);
  const x0 = _pA[0], y0 = _pA[1];
  const x1 = _pB[0], y1 = _pB[1];
  if (!Number.isFinite(x0 + y0 + x1 + y1)) return false;
  const dx = x1 - x0, dy = y1 - y0;
  const chord2 = dx * dx + dy * dy;
  if (chord2 < 57600) {
    if (Math.max(x0, x1) < -48 || Math.min(x0, x1) > G.W + 48 || Math.max(y0, y1) < -48 || Math.min(y0, y1) > G.H + 48) {
      return false;
    }
  }
  if (chord2 <= 100 || maxDepth <= 0) {
    path.moveTo(x0, y0);
    path.lineTo(x1, y1);
    return true;
  }
  path.moveTo(x0, y0);
  const emitSub = (qa, qb, xa, ya, xb, yb, depth) => {
    const sdx = xb - xa, sdy = yb - ya;
    if (depth <= 0 || sdx * sdx + sdy * sdy <= 100) {
      path.lineTo(xb, yb);
      return;
    }
    const mx = qa[0] + qb[0], my = qa[1] + qb[1], mz = qa[2] + qb[2];
    const ml = Math.hypot(mx, my, mz);
    if (!(ml > 1e-6)) {
      path.lineTo(xb, yb);
      return;
    }
    const qm = [mx / ml, my / ml, mz / ml];
    projectFn(G, qm, _pM);
    const xm = _pM[0], ym = _pM[1];
    emitSub(qa, qm, xa, ya, xm, ym, depth - 1);
    emitSub(qm, qb, xm, ym, xb, yb, depth - 1);
  };
  const depthLimit = Math.min(az, bz) < -0.6 ? Math.max(maxDepth, 4) : maxDepth;
  emitSub(p0, p1, x0, y0, x1, y1, depthLimit);
  return true;
}

/**
 * Trace body-fixed spherical dashes on Stereographic, Projective disc, and Equal-area (Lambert) charts.
 */
export function traceSphereProjectedDashes(path, circles, G, zCut, spec, projectFn) {
  if (!circles || !circles.length || !spec) return false;
  const { count, trig } = spec;
  let drew = false;
  for (let ci = 0; ci < circles.length; ci++) {
    const item = circles[ci];
    if (!item) continue;
    if (isFullCircleEntry(item)) {
      const frame = circleFrame(item, null);
      if (!frame) continue;
      const { e1, e2 } = frame;
      const e1x = e1[0], e1y = e1[1], e1z = e1[2];
      const e2x = e2[0], e2y = e2[1], e2z = e2[2];
      for (let k = 0; k < count; k++) {
        const off = k * 4;
        const c0 = trig[off], s0 = trig[off + 1];
        const c1 = trig[off + 2], s1 = trig[off + 3];
        const az = c0 * e1z + s0 * e2z;
        const bz = c1 * e1z + s1 * e2z;
        if (az < zCut && bz < zCut) continue;
        const a = [c0 * e1x + s0 * e2x, c0 * e1y + s0 * e2y, az];
        const b = [c1 * e1x + s1 * e2x, c1 * e1y + s1 * e2y, bz];
        if (traceProjectedDashSeg(path, a, b, G, zCut, projectFn, 3)) drew = true;
      }
    } else {
      const pts = Array.isArray(item) ? item : item.pts;
      if (!pts || pts.length < 2) continue;
      const ends = runDashEnds(pts, null, spec);
      for (let i = 0; i < ends.length; i += 2) if (traceProjectedDashSeg(path, ends[i], ends[i + 1], G, zCut, projectFn, 3)) drew = true;
    }
  }
  return drew;
}

/** Where the step a → b of a lifted great circle (e1, e2) stands at the share t of it, at the angle `ang` of the circle: at an end of it, that end. `near`: the sheet's rule for the next point. */
function liftedAt(a, b, t, ang, e1, e2, near) {
  if (t <= 1e-6) return a;
  if (t >= 1 - 1e-6) return b;
  const c = Math.cos(ang), s = Math.sin(ang);
  return near([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], norm3([
    c * e1[0] + s * e2[0],
    c * e1[1] + s * e2[1],
    c * e1[2] + s * e2[2],
  ]));
}

/**
 * Slice a Peirce-lifted great circle into exact S^2-angle dash polylines in Peirce (u, v) coordinates.
 * Works identically regardless of which branch-point start vertex `peirceLiftCurve` picked.
 * `near(from, q)`: the copy of the ball's point q nearest to a place of the sheet. Peirce's own by default; with
 * sheetNear of Lee's triangle or of Mercator's strip, and a line that sheetLift carried onto it, the same cut for them.
 */
export function sliceLiftedPeirceDashes(lifted, circle, spec, near = peirceLiftNext) {
  if (!lifted || !lifted.pts || lifted.pts.length < 2 || !lifted.s2 || !spec) return null;
  const frame = circleFrame(circle, null);
  if (!frame) return null;
  const { e1, e2 } = frame;
  const { pts, s2, kind, evenOnly } = lifted;
  const L = pts.length;
  const nSeg = kind === 'closed' ? L : L - 1;
  const { period, dash } = spec;
  const halfDash = 0.5 * dash;

  const thetas = new Float64Array(L);
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (let i = 0; i < L; i++) {
    const p = s2[i];
    thetas[i] = Math.atan2(dot3(p, e2), dot3(p, e1));
    const u = pts[i][0], v = pts[i][1];
    if (u < uMin) uMin = u; if (u > uMax) uMax = u;
    if (v < vMin) vMin = v; if (v > vMax) vMax = v;
  }

  const polylines = [];
  let cur = null;
  let curEndedAtVertex = false;

  const flushCur = () => {
    if (cur && cur.length >= 4) polylines.push(new Float64Array(cur));
    cur = null;
    curEndedAtVertex = false;
  };

  for (let i = 0; i < nSeg; i++) {
    const j = (i + 1) % L;
    const thA = thetas[i];
    let dTh = thetas[j] - thA;
    while (dTh > Math.PI) dTh -= TAU;
    while (dTh <= -Math.PI) dTh += TAU;
    if (Math.abs(dTh) < 1e-10) {
      flushCur();
      continue;
    }
    const thB = thA + dTh;
    const lo = Math.min(thA, thB);
    const hi = Math.max(thA, thB);
    const kMin = Math.floor((lo - halfDash) / period);
    const kMax = Math.ceil((hi + halfDash) / period);

    const kStart = dTh >= 0 ? kMin : kMax;
    const kStep = dTh >= 0 ? 1 : -1;
    const kLimit = dTh >= 0 ? kMax + 1 : kMin - 1;

    let segTouchedEnd = false;
    for (let k = kStart; k !== kLimit; k += kStep) {
      const center = k * period;
      const sLo = Math.max(lo, center - halfDash);
      const sHi = Math.min(hi, center + halfDash);
      if (sHi - sLo <= 1e-7) continue;
      let tA = (sLo - thA) / dTh;
      let tB = (sHi - thA) / dTh;
      if (tA > tB) { const tmp = tA; tA = tB; tB = tmp; }
      tA = Math.max(0, Math.min(1, tA));
      tB = Math.max(0, Math.min(1, tB));
      if (tB - tA <= 1e-7) continue;

      const z0 = liftedAt(pts[i], pts[j], tA, thA + tA * dTh, e1, e2, near);
      const z1 = liftedAt(pts[i], pts[j], tB, thA + tB * dTh, e1, e2, near);
      if (cur && curEndedAtVertex && tA <= 1e-6) {
        cur.push(z1[0], z1[1]);
      } else {
        flushCur();
        cur = [z0[0], z0[1], z1[0], z1[1]];
      }
      if (tB >= 1 - 1e-6) {
        curEndedAtVertex = true;
        segTouchedEnd = true;
      } else {
        flushCur();
      }
    }
    if (!segTouchedEnd) flushCur();
  }
  flushCur();

  if (kind === 'closed' && polylines.length >= 2) {
    const first = polylines[0];
    const last = polylines[polylines.length - 1];
    const dx = last[last.length - 2] - first[0];
    const dy = last[last.length - 1] - first[1];
    if (dx * dx + dy * dy < 1e-10) {
      const merged = new Float64Array(last.length + first.length - 2);
      merged.set(last, 0);
      merged.set(first.subarray(2), last.length);
      polylines[0] = merged;
      polylines.pop();
    }
  }

  return { polylines, evenOnly: !!evenOnly, bbox: [uMin, uMax, vMin, vMax] };
}

const IN_PLACE = { a: 1, d: 1, e: 0, f: 0 };
/** The dashes of a line on a sheet, brought to a tile (sphere-chart.js, onSheet), or in the sheet's own unit, v up. */
function traceDashes(path, polylines, { a, d, e, f }) {
  for (const poly of polylines) {
    if (poly.length < 4) continue;
    path.moveTo(e + a * poly[0], f + d * poly[1]);
    for (let k = 2; k < poly.length; k += 2) path.lineTo(e + a * poly[k], f + d * poly[k + 1]);
  }
  return path;
}
/**
 * Lay the dashes of a line (sliceLiftedPeirceDashes) in every copy of the ball that shows some of them, onto `path`. A tile is a copy as sheetCopies gives it, { s, u, v, even }: what is at Z of the first copy is at s Z + [u, v] of
 * this one. So in a picture that `moves` they are traced once, and each copy takes them by one call. Until Tue 29 Dec 2026 they were laid dash by dash in each: 77,000 calls of the canvas a picture of Lee's triangle on his laptop, 46,000 of
 * Peirce's square on his phone. (A picture that stands is painted once, and has every point where the page's own numbers have it: laid by the browser's a line's edge falls now and then on the other side of a pixel's quarter.)
 */
export function stampPeirceDashes(path, dashed, tiles, G, tileBBoxVisibleFn, moves = false) {
  if (!dashed || !dashed.polylines || !dashed.polylines.length) return false;
  let drew = false;
  for (const tile of tiles) {
    if ((dashed.evenOnly && !tile.even) || (tileBBoxVisibleFn && !tileBBoxVisibleFn(dashed.bbox, tile, G, 16))) continue;
    const at = onSheet(G, tile);
    if (moves) path.addPath((dashed.path ??= traceDashes(new Path2D(), dashed.polylines, IN_PLACE)), at); else traceDashes(path, dashed.polylines, at);
    drew = true;
  }
  return drew;
}
